/**
 * SimBrief OFP JSON parser.
 *
 * Input is treated strictly as data: it is parsed with JSON.parse (never
 * evaluated), size-limited, and every field is read defensively. SimBrief's
 * JSON is produced from its XML output, so values are usually strings and
 * empty elements frequently appear as `{}`; both are handled here.
 *
 * Nothing is ever substituted for a missing value: missing fields stay null
 * and are reported in `issues`.
 */
import { z } from "zod";
import type { AirportInfo, FlightPlan, NavlogFix, ParseIssue } from "./types";

export const MAX_OFP_BYTES = 10 * 1024 * 1024;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

/** Minimal structural schema: the sections without which a profile cannot be built. */
const OfpShape = z.object({
  origin: z.record(z.string(), z.unknown()),
  destination: z.record(z.string(), z.unknown()),
  navlog: z.unknown().optional(),
  general: z.record(z.string(), z.unknown()).optional(),
  aircraft: z.record(z.string(), z.unknown()).optional(),
});

function str(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "string") {
    const t = v.trim();
    return t === "" ? null : t.slice(0, 5000);
  }
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return null; // objects ({}), arrays, booleans → not a usable string
}

function numv(v: unknown): number | null {
  const s = str(v);
  if (s === null) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function get(o: unknown, path: string): unknown {
  let cur: unknown = o;
  for (const k of path.split(".")) {
    if (!isObj(cur)) return undefined;
    cur = cur[k];
  }
  return cur;
}

function parseMach(v: unknown): number | null {
  const s = str(v);
  if (!s) return null;
  let n = Number(s.replace(/^M/i, ""));
  if (!Number.isFinite(n)) return null;
  if (n > 5) n = n / 100; // "78" → 0.78
  if (n > 0 && n < 5) return n;
  return null;
}

/**
 * True course of the planned runway from SimBrief's runway analysis section
 * (tlr.takeoff / tlr.landing → runway[] { identifier, true_course }), when the OFP has it.
 */
function runwayHeading(data: Obj, phase: "takeoff" | "landing", rwy: string | null): number | null {
  if (!rwy) return null;
  const raw = get(data, `tlr.${phase}.runway`);
  const list: unknown[] = Array.isArray(raw) ? raw : isObj(raw) ? [raw] : [];
  const r = list.find((x) => isObj(x) && str(x.identifier)?.toUpperCase() === rwy.toUpperCase());
  const h = r ? numv(get(r, "true_course")) : null;
  return h !== null && h >= 0 && h <= 360 ? h : null;
}

function airport(o: unknown): AirportInfo {
  return {
    icao: str(get(o, "icao_code")),
    iata: str(get(o, "iata_code")),
    name: str(get(o, "name")),
    elevationFt: numv(get(o, "elevation")),
    runway: str(get(o, "plan_rwy")),
    runwayTrueHeading: null,
    lat: numv(get(o, "pos_lat")),
    lon: numv(get(o, "pos_long")),
    metar: str(get(o, "metar")),
    taf: str(get(o, "taf")),
    transitionAltFt: numv(get(o, "trans_alt")),
    transitionLevelFt: numv(get(o, "trans_level")),
  };
}

function stage(v: unknown): NavlogFix["stage"] {
  const s = str(v)?.toUpperCase();
  return s === "CLB" || s === "CRZ" || s === "DSC" ? s : null;
}

function hashString(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export class OfpParseError extends Error {}

export function parseOfpText(text: string, meta: Pick<FlightPlan, "importMethod"> & { fileName?: string }): FlightPlan {
  if (text.length > MAX_OFP_BYTES) throw new OfpParseError("File is larger than 10 MB and was rejected.");
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new OfpParseError(`The file is not valid JSON (${(e as Error).message}).`);
  }
  return parseOfp(data, meta);
}

export function parseOfp(data: unknown, meta: Pick<FlightPlan, "importMethod"> & { fileName?: string }): FlightPlan {
  if (!isObj(data)) throw new OfpParseError("The JSON root must be an object.");
  // SimBrief error responses carry fetch.status with an error text.
  const fetchStatus = str(get(data, "fetch.status"));
  if (fetchStatus && fetchStatus.toLowerCase() !== "success") {
    throw new OfpParseError(`SimBrief returned an error: ${fetchStatus}`);
  }
  const shape = OfpShape.safeParse(data);
  if (!shape.success) {
    const missing = shape.error.issues.map((i) => i.path.join(".") || "(root)");
    throw new OfpParseError(
      `This does not look like a SimBrief OFP JSON file. Missing or invalid sections: ${[...new Set(missing)].join(", ")}.`,
    );
  }

  const issues: ParseIssue[] = [];
  const need = (value: unknown, field: string, label: string, severity: ParseIssue["severity"] = "warning") => {
    if (value === null || value === undefined) issues.push({ severity, field, message: `${label} is missing from the OFP.` });
  };

  const origin = airport(data.origin);
  const destination = airport(data.destination);
  origin.runwayTrueHeading = runwayHeading(data, "takeoff", origin.runway);
  destination.runwayTrueHeading = runwayHeading(data, "landing", destination.runway);
  const altRaw = data.alternate;
  const alternate = isObj(altRaw) ? airport(altRaw) : Array.isArray(altRaw) && isObj(altRaw[0]) ? airport(altRaw[0]) : null;

  // ---- navlog ----
  const fixRaw = get(data, "navlog.fix");
  const fixArr: unknown[] = Array.isArray(fixRaw) ? fixRaw : isObj(fixRaw) ? [fixRaw] : [];
  let cum = 0;
  let cumValid = true;
  const navlog: NavlogFix[] = fixArr.filter(isObj).map((f, index) => {
    const leg = numv(f.distance);
    if (leg === null) cumValid = false;
    else cum += leg;
    return {
      index,
      ident: str(f.ident) ?? `#${index + 1}`,
      name: str(f.name),
      type: str(f.type),
      airway: str(f.via_airway),
      stage: stage(f.stage),
      isSidStar: str(f.is_sid_star) === "1",
      lat: numv(f.pos_lat),
      lon: numv(f.pos_long),
      altitudeFt: numv(f.altitude_feet),
      iasKt: numv(f.ind_airspeed) || null, // SimBrief uses 0 when not applicable
      tasKt: numv(f.true_airspeed) || null,
      mach: parseMach(f.mach),
      gsKt: numv(f.groundspeed) || null,
      legDistNm: leg,
      cumDistNm: cumValid ? cum : null,
      legTimeSec: numv(f.time_leg),
      totalTimeSec: numv(f.time_total),
      oatC: numv(f.oat),
      isaDevC: numv(f.oat_isa_dev),
      windDir: numv(f.wind_dir),
      windSpdKt: numv(f.wind_spd),
      fuelOnboard: numv(f.fuel_plan_onboard),
    };
  });

  if (navlog.length === 0)
    issues.push({ severity: "error", field: "navlog.fix", message: "The OFP has no navigation log. The altitude/speed profile cannot be generated." });
  else {
    if (!cumValid) issues.push({ severity: "warning", field: "navlog.fix[].distance", message: "Some navlog legs have no distance; cumulative distances are unavailable after that point." });
    const noAlt = navlog.filter((f) => f.altitudeFt === null).length;
    if (noAlt) issues.push({ severity: "warning", field: "navlog.fix[].altitude_feet", message: `${noAlt} navlog fix(es) have no planned altitude.` });
    const noTime = navlog.filter((f) => f.totalTimeSec === null).length;
    if (noTime) issues.push({ severity: "info", field: "navlog.fix[].time_total", message: `${noTime} navlog fix(es) have no elapsed time; times and vertical speeds near them are unavailable.` });
    const noIas = navlog.filter((f) => f.iasKt === null).length;
    if (noIas === navlog.length) issues.push({ severity: "info", field: "navlog.fix[].ind_airspeed", message: "The navlog contains no indicated airspeeds." });
    if (!navlog.some((f) => f.ident === "TOC")) issues.push({ severity: "info", field: "navlog.fix", message: "No TOC (top of climb) fix found; it will be derived from navlog stages." });
    if (!navlog.some((f) => f.ident === "TOD")) issues.push({ severity: "info", field: "navlog.fix", message: "No TOD (top of descent) fix found; it will be derived from navlog stages." });
    // consistency: totals must be non-decreasing
    for (let i = 1; i < navlog.length; i++) {
      const a = navlog[i - 1].totalTimeSec, b = navlog[i].totalTimeSec;
      if (a !== null && b !== null && b < a) {
        issues.push({ severity: "warning", field: `navlog.fix[${i}].time_total`, message: `Elapsed time decreases at ${navlog[i].ident}; timing data may be inconsistent.` });
        break;
      }
    }
  }

  const unitsRaw = str(get(data, "params.units"))?.toLowerCase();
  const units = unitsRaw === "kgs" || unitsRaw === "lbs" ? unitsRaw : null;

  const plan: FlightPlan = {
    id: "",
    importedAt: new Date().toISOString(),
    importMethod: meta.importMethod,
    fileName: meta.fileName,
    synthetic: str(get(data, "params.synthetic_test_fixture")) === "1",
    ofpId: str(get(data, "params.request_id")),
    airline: str(get(data, "general.icao_airline")),
    flightNumber: str(get(data, "general.flight_number")),
    callsign: str(get(data, "atc.callsign")),
    origin,
    destination,
    alternate,
    route: str(get(data, "general.route")),
    routeDistanceNm: numv(get(data, "general.route_distance")),
    airDistanceNm: numv(get(data, "general.air_distance")),
    initialAltitudeFt: numv(get(data, "general.initial_altitude")),
    stepClimbString: str(get(data, "general.stepclimb_string")),
    costIndex: str(get(data, "general.costindex")),
    climbProfile: str(get(data, "general.climb_profile")),
    cruiseProfile: str(get(data, "general.cruise_profile")),
    descentProfile: str(get(data, "general.descent_profile")),
    avgWindComponentKt: numv(get(data, "general.avg_wind_comp")),
    avgIsaDevC: numv(get(data, "general.avg_temp_dev")),
    aircraft: {
      icao: str(get(data, "aircraft.icaocode")) ?? str(get(data, "aircraft.icao_code")),
      name: str(get(data, "aircraft.name")),
      baseType: str(get(data, "aircraft.base_type")),
      registration: str(get(data, "aircraft.reg")),
      engines: str(get(data, "aircraft.engines")),
      selcal: str(get(data, "aircraft.selcal")),
    },
    units,
    fuel: {
      rampFuel: numv(get(data, "fuel.plan_ramp")),
      takeoffFuel: numv(get(data, "fuel.plan_takeoff")),
      landingFuel: numv(get(data, "fuel.plan_landing")),
      tripBurn: numv(get(data, "fuel.enroute_burn")),
      reserve: numv(get(data, "fuel.reserve")),
      alternateBurn: numv(get(data, "fuel.alternate_burn")),
      contingency: numv(get(data, "fuel.contingency")),
      extra: numv(get(data, "fuel.extra")),
    },
    weights: {
      payload: numv(get(data, "weights.payload")),
      paxCount: numv(get(data, "weights.pax_count")),
      estZfw: numv(get(data, "weights.est_zfw")),
      estTow: numv(get(data, "weights.est_tow")),
      estLdw: numv(get(data, "weights.est_ldw")),
      maxZfw: numv(get(data, "weights.max_zfw")),
      maxTow: numv(get(data, "weights.max_tow")),
      maxLdw: numv(get(data, "weights.max_ldw")),
    },
    times: {
      schedOut: numv(get(data, "times.sched_out")),
      schedOff: numv(get(data, "times.sched_off")),
      schedOn: numv(get(data, "times.sched_on")),
      schedIn: numv(get(data, "times.sched_in")),
      estTimeEnrouteSec: numv(get(data, "times.est_time_enroute")),
      estBlockSec: numv(get(data, "times.est_block")),
      taxiOutSec: numv(get(data, "times.taxi_out")),
      taxiInSec: numv(get(data, "times.taxi_in")),
    },
    navlog,
    issues,
    corrections: [],
  };

  // ---- required / recommended field report ----
  need(origin.icao, "origin.icao_code", "Departure airport", "error");
  need(destination.icao, "destination.icao_code", "Arrival airport", "error");
  need(origin.elevationFt, "origin.elevation", "Departure elevation");
  need(destination.elevationFt, "destination.elevation", "Arrival elevation");
  need(origin.runway, "origin.plan_rwy", "Departure runway", "info");
  need(destination.runway, "destination.plan_rwy", "Arrival runway", "info");
  need(plan.aircraft.icao, "aircraft.icaocode", "Aircraft ICAO type");
  need(plan.initialAltitudeFt, "general.initial_altitude", "Initial cruise altitude");
  need(plan.route, "general.route", "Route string", "info");
  need(plan.units, "params.units", "Weight units", "info");
  need(plan.weights.estLdw, "weights.est_ldw", "Estimated landing weight", "info");
  need(plan.times.schedOff, "times.sched_off", "Scheduled take-off time", "info");
  if (plan.synthetic)
    issues.unshift({ severity: "warning", field: "params", message: "This is a SYNTHETIC TEST FIXTURE shipped with FLIGHT PROFILE, not a real SimBrief OFP." });

  if (origin.icao && destination.icao && origin.icao === destination.icao)
    issues.push({ severity: "info", field: "destination.icao_code", message: "Departure and arrival airports are identical." });

  plan.id = hashString(
    [plan.ofpId, origin.icao, destination.icao, plan.flightNumber, navlog.length, plan.times.schedOff].join("|"),
  );
  return plan;
}

export function hasBlockingErrors(plan: FlightPlan): boolean {
  return plan.issues.some((i) => i.severity === "error");
}
