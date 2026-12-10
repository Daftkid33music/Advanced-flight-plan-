/**
 * FLIGHT PROFILE performance engine.
 *
 * Inputs : a parsed SimBrief OFP + the resolved aircraft record (verified values only).
 * Output : chart points, flight phases, configuration events, progression rows
 *          and a timeline. Every number is a ReliableValue with its provenance.
 *
 * Rules enforced here:
 *  - SimBrief navlog values are VERIFIED (source: imported OFP), never altered.
 *  - Conversions (IAS↔Mach↔TAS), vertical speeds, crossover altitudes and
 *    interpolated crossing times are ESTIMATED, with the method recorded.
 *  - Aircraft limits/configuration come ONLY from verified database values.
 *  - Anything else is UNAVAILABLE, with the reason.
 */
import {
  ATMOSPHERE_METHOD,
  casToMach,
  crossoverAltitudeFt,
  machToCas,
  machToTas,
} from "../atmosphere";
import type { ResolvedAircraft, ResolvedValue } from "../aircraft/resolve";
import { PERF_KEYS, type PerfKey } from "../aircraft/types";
import {
  SIMBRIEF_SOURCE,
  estimated,
  num,
  unavailable,
  verified,
  type ReliableValue,
  type SourceRef,
} from "../reliability";
import type { FlightPlan } from "../simbrief/types";

export const ENGINE_VERSION = "1.0.0";

export type PhaseId =
  | "takeoff"
  | "initial_climb"
  | "climb"
  | "cruise"
  | "initial_descent"
  | "descent"
  | "approach"
  | "final_approach"
  | "landing";

export const PHASE_META: Record<PhaseId, { name: string; color: string; rule: string }> = {
  takeoff: { name: "Take-off", color: "#1F3A93", rule: "Runway to 1,500 ft above departure elevation (display convention)." },
  initial_climb: { name: "Initial climb", color: "#2E6FD8", rule: "1,500 ft above departure elevation to 10,000 ft (or to top of climb if lower)." },
  climb: { name: "Climb", color: "#0E9AA7", rule: "10,000 ft to top of climb (SimBrief TOC)." },
  cruise: { name: "Cruise", color: "#2BA84A", rule: "SimBrief top of climb to top of descent, including step climbs." },
  initial_descent: { name: "Initial descent", color: "#7B4FD6", rule: "Top of descent to the estimated descent Mach/IAS crossover altitude (only when the descent schedule has a Mach segment)." },
  descent: { name: "Descent", color: "#B5389C", rule: "Crossover altitude (or TOD) to 10,000 ft." },
  approach: { name: "Approach", color: "#D9478A", rule: "10,000 ft to 3,000 ft above arrival elevation." },
  final_approach: { name: "Final approach", color: "#D9534F", rule: "3,000 ft to 1,000 ft above arrival elevation." },
  landing: { name: "Landing", color: "#A61E22", rule: "1,000 ft above arrival elevation to touchdown." },
};
export const PHASE_ORDER: PhaseId[] = Object.keys(PHASE_META) as PhaseId[];

export interface Ref {
  label: string;
  rv: ReliableValue;
}

export interface ProfilePoint {
  key: string;
  ident: string;
  name: string | null;
  kind: "origin" | "fix" | "destination" | "derived";
  stage: string | null;
  distNm: number;
  altFt: number;
  timeSec: number | null;
  ias: ReliableValue;
  mach: ReliableValue;
  tas: ReliableValue;
  gs: ReliableValue;
  /** Vertical speed on the segment ending at this point. */
  vs: ReliableValue;
  oatC: number | null;
  windDir: number | null;
  windSpdKt: number | null;
  airway: string | null;
}

export interface FlightEvent {
  id: string;
  phaseId: PhaseId;
  kind: "milestone" | "transition" | "configuration" | "restriction" | "limit" | "warning";
  title: string;
  detail: string;
  distNm: number | null;
  altFt: number | null;
  timeSec: number | null;
  rv?: ReliableValue;
  /** True when the content comes from the aircraft database. */
  aircraftSpecific: boolean;
}

export interface Phase {
  id: PhaseId;
  name: string;
  color: string;
  rule: string;
  startDist: number;
  endDist: number;
  startAlt: number;
  endAlt: number;
  startTime: number | null;
  endTime: number | null;
  refs: Ref[];
  configuration: Ref[];
  events: FlightEvent[];
}

export interface ProgressionRow {
  id: string;
  phaseId: PhaseId;
  label: string;
  type: "phase" | "milestone";
  distNm: number;
  timeSec: number | null;
  altitude: ReliableValue;
  ias: ReliableValue;
  mach: ReliableValue;
  tas: ReliableValue;
  gs: ReliableValue;
  vs: ReliableValue;
  configuration: string;
  configurationStatus: ReliableValue["status"];
  events: string[];
  details: Ref[];
}

export interface TimelineItem {
  id: string;
  label: string;
  phaseId: PhaseId | null;
  elapsed: ReliableValue; // seconds from take-off
  clockUtc: ReliableValue; // unix seconds
  distNm: number | null;
  altFt: number | null;
}

export interface SpeedSchedule {
  raw: string | null;
  iasLow: ReliableValue; // below FL100
  ias: ReliableValue;
  mach: ReliableValue;
  crossoverFt: ReliableValue;
}

export interface GeneratedProfile {
  engineVersion: string;
  generatedAt: string;
  planId: string;
  aircraftLabel: string;
  simulator: string;
  summary: Ref[];
  points: ProfilePoint[];
  phases: Phase[];
  events: FlightEvent[];
  rows: ProgressionRow[];
  timeline: TimelineItem[];
  climbSchedule: SpeedSchedule;
  descentSchedule: SpeedSchedule;
  cruise: Ref[];
  limits: Ref[];
  warnings: string[];
  sources: SourceRef[];
  methods: string[];
  maxAltFt: number;
  totalDistNm: number;
}

// ---------------------------------------------------------------------------

const fmt = (n: number, d = 0) => n.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d });

function dbSource(r: ResolvedValue, aircraft: ResolvedAircraft): SourceRef {
  return {
    title: r.value.source.title,
    reference: r.value.source.reference,
    url: r.value.source.url,
    lastChecked: r.value.lastChecked,
  };
}

function dbRv(r: ResolvedValue, aircraft: ResolvedAircraft): ReliableValue {
  const appliesTo =
    r.level === "implementation"
      ? `${aircraft.variant.name} · ${aircraft.implementation?.product}`
      : `${aircraft.variant.name} (real-aircraft reference)`;
  const limitations: string[] = [];
  if (r.level === "variant" && aircraft.implementation)
    limitations.push(`Not specific to ${aircraft.implementation.product}; the add-on implementation may differ.`);
  if (r.value.notes) limitations.push(r.value.notes);
  return verified(r.value.value, r.value.unit, dbSource(r, aircraft), {
    appliesTo,
    conditions: [r.value.configuration, r.value.conditions].filter(Boolean).join(" · ") || undefined,
    limitations: limitations.length ? limitations : undefined,
  });
}

function dbFirst(aircraft: ResolvedAircraft | null, key: PerfKey): ReliableValue | null {
  const r = aircraft?.values.get(key)?.[0];
  return r && aircraft ? dbRv(r, aircraft) : null;
}

function dbAll(aircraft: ResolvedAircraft | null, key: PerfKey): Ref[] {
  if (!aircraft) return [];
  return (aircraft.values.get(key) ?? []).map((r) => ({
    label: r.value.configuration ? `${PERF_KEYS[key].label.split(" — ")[0]} ${r.value.configuration}` : PERF_KEYS[key].label,
    rv: dbRv(r, aircraft),
  }));
}

const noDb = (what: string, aircraft: ResolvedAircraft | null) =>
  unavailable(`No verified ${what} in the aircraft database for ${aircraft?.label ?? "the selected aircraft"}.`);

/** Parse SimBrief climb/descent profile strings such as "250/300/78" or "M78/300/250". */
export function parseSpeedSchedule(raw: string | null, kind: "climb" | "descent", field: string): SpeedSchedule {
  const src = SIMBRIEF_SOURCE(`general.${field} = "${raw ?? ""}"`);
  const lim = ["SimBrief planning schedule selected for this OFP; not validated against aircraft documentation."];
  const base: SpeedSchedule = {
    raw,
    iasLow: unavailable("Not stated in the SimBrief speed schedule."),
    ias: unavailable("Not stated in the SimBrief speed schedule."),
    mach: unavailable("Not stated in the SimBrief speed schedule."),
    crossoverFt: unavailable("Requires both an IAS and a Mach in the speed schedule."),
  };
  if (!raw) return { ...base, ias: unavailable(`general.${field} missing from OFP.`), mach: unavailable(`general.${field} missing from OFP.`) };
  const tokens = raw.split("/").map((t) => t.trim().replace(/^M/i, ""));
  if (tokens.length < 2 || tokens.some((t) => !/^\d*\.?\d+$/.test(t))) {
    const r = unavailable(`SimBrief schedule "${raw}" is not an IAS/Mach schedule (e.g. a cost-index or named profile).`);
    return { ...base, iasLow: r, ias: r, mach: r };
  }
  const nums = tokens.map(Number);
  const machs = nums.filter((n) => n < 100).map((n) => (n >= 1 ? n / 100 : n));
  const iass = nums.filter((n) => n >= 100);
  if (machs.length > 1 || iass.length > 2) return base;
  const ordered = kind === "climb" ? iass : [...iass].reverse(); // descent strings list low speed last
  if (iass.length === 2) {
    base.iasLow = verified(ordered[0], "kt", src, { conditions: "Below 10,000 ft", limitations: lim });
    base.ias = verified(ordered[1], "kt", src, { conditions: "Above 10,000 ft", limitations: lim });
  } else if (iass.length === 1) base.ias = verified(iass[0], "kt", src, { limitations: lim });
  if (machs.length === 1) base.mach = verified(machs[0], "M", src, { limitations: lim });
  const ias = num(base.ias), mach = num(base.mach);
  if (ias !== null && mach !== null) {
    const x = crossoverAltitudeFt(ias, mach);
    base.crossoverFt =
      x === null
        ? unavailable(`No crossover altitude exists for ${ias} kt / M${mach.toFixed(2)} below 60,000 ft.`)
        : estimated(Math.round(x / 100) * 100, "ft", "Pressure altitude where CAS equals the scheduled Mach (ISA pressure model, temperature-independent).", [
            `IAS ${ias} kt (SimBrief schedule)`,
            `Mach ${mach.toFixed(2)} (SimBrief schedule)`,
          ], { limitations: ["IAS treated as CAS (instrument/position error not modelled).", "Rounded to the nearest 100 ft."] });
  }
  return base;
}

interface Cross {
  distNm: number;
  timeSec: number | null;
  timeEstimated: boolean;
}

/** Linear interpolation of distance/time where the profile crosses `level`. */
function crossing(points: ProfilePoint[], level: number, from: number, to: number, dir: "up" | "down"): Cross | null {
  for (let i = Math.max(from, 1); i <= to && i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const hit = dir === "up" ? a.altFt < level && b.altFt >= level : a.altFt > level && b.altFt <= level;
    if (!hit) continue;
    const f = (level - a.altFt) / (b.altFt - a.altFt);
    const d = a.distNm + f * (b.distNm - a.distNm);
    let t: number | null = null;
    if (a.timeSec !== null && b.timeSec !== null) t = a.timeSec + f * (b.timeSec - a.timeSec);
    return { distNm: d, timeSec: t, timeEstimated: f > 0 && f < 1 };
  }
  return null;
}

function rangeRv(values: ReliableValue[], unit: string, digits = 0): ReliableValue {
  const known = values.filter((v) => typeof v.value === "number");
  if (known.length === 0) return unavailable("No values available for this segment.");
  const nums = known.map((v) => v.value as number);
  const min = Math.min(...nums), max = Math.max(...nums);
  const allVerified = known.every((v) => v.status === "VERIFIED");
  const r = Number(min.toFixed(digits)), R = Number(max.toFixed(digits));
  if (allVerified)
    return verified(r, unit, known[0].source!, { valueMax: R !== r ? R : undefined } as Partial<ReliableValue>);
  const firstEst = known.find((v) => v.status === "ESTIMATED");
  return estimated(r, unit, firstEst?.method ?? "Mixture of sourced and calculated values.", firstEst?.inputs ?? [], {
    valueMax: R !== r ? R : undefined,
    limitations: ["Range combines sourced navlog values and calculated values."],
  } as Partial<ReliableValue>);
}

// ---------------------------------------------------------------------------

export function generateProfile(plan: FlightPlan, aircraft: ResolvedAircraft | null, simulatorName: string): GeneratedProfile {
  const warnings: string[] = [...(aircraft?.warnings ?? [])];
  const methods = new Set<string>();
  const e0 = plan.origin.elevationFt;
  const e1 = plan.destination.elevationFt;
  if (e0 === null) warnings.push("Departure elevation missing: take-off is plotted at 0 ft and AGL-based phase boundaries are approximate.");
  if (e1 === null) warnings.push("Arrival elevation missing: landing is plotted at 0 ft and AGL-based phase boundaries are approximate.");
  const elev0 = e0 ?? 0, elev1 = e1 ?? 0;

  // ---------------- points ----------------
  const points: ProfilePoint[] = [];
  const isaDev = plan.avgIsaDevC;
  const fixToPoint = (f: FlightPlan["navlog"][number]): ProfilePoint | null => {
    if (f.altitudeFt === null || f.cumDistNm === null) return null;
    const ref = (field: string) => SIMBRIEF_SOURCE(`navlog.fix[${f.index}] (${f.ident}).${field}`);
    let ias: ReliableValue = f.iasKt !== null ? verified(f.iasKt, "kt", ref("ind_airspeed")) : unavailable("No IAS in navlog for this fix.");
    let mach: ReliableValue = f.mach !== null ? verified(f.mach, "M", ref("mach")) : unavailable("No Mach in navlog for this fix.");
    let tas: ReliableValue = f.tasKt !== null ? verified(f.tasKt, "kt", ref("true_airspeed")) : unavailable("No TAS in navlog for this fix.");
    const gs: ReliableValue = f.gsKt !== null ? verified(f.gsKt, "kt", ref("groundspeed")) : unavailable("No ground speed in navlog for this fix.");
    const alt = f.altitudeFt;
    if (f.iasKt === null && f.mach !== null && alt > 0) {
      ias = estimated(Math.round(machToCas(f.mach, alt)), "kt", ATMOSPHERE_METHOD, [`Mach ${f.mach} (navlog)`, `${fmt(alt)} ft pressure altitude`]);
      methods.add(ATMOSPHERE_METHOD);
    }
    if (f.mach === null && f.iasKt !== null) {
      mach = estimated(Number(casToMach(f.iasKt, alt).toFixed(3)), "M", ATMOSPHERE_METHOD, [`IAS ${f.iasKt} kt (navlog)`, `${fmt(alt)} ft pressure altitude`]);
      methods.add(ATMOSPHERE_METHOD);
    }
    if (f.tasKt === null) {
      const m = num(mach);
      if (m !== null) {
        const tempNote = f.oatC !== null ? `OAT ${f.oatC} °C (navlog)` : isaDev !== null ? `ISA ${isaDev >= 0 ? "+" : ""}${isaDev} °C (OFP average)` : "ISA temperature (no OAT in OFP)";
        tas = estimated(Math.round(machToTas(m, alt, f.oatC, isaDev ?? 0)), "kt", ATMOSPHERE_METHOD, [`Mach ${m.toFixed(3)}`, tempNote]);
        methods.add(ATMOSPHERE_METHOD);
      }
    }
    return {
      key: `fix-${f.index}`,
      ident: f.ident,
      name: f.name,
      kind: "fix",
      stage: f.stage,
      distNm: f.cumDistNm,
      altFt: alt,
      timeSec: f.totalTimeSec,
      ias,
      mach,
      tas,
      gs,
      vs: unavailable("First point."),
      oatC: f.oatC,
      windDir: f.windDir,
      windSpdKt: f.windSpdKt,
      airway: f.airway,
    };
  };

  points.push({
    key: "origin",
    ident: plan.origin.icao ?? "DEP",
    name: plan.origin.name,
    kind: "origin",
    stage: "CLB",
    distNm: 0,
    altFt: elev0,
    timeSec: 0,
    ias: unavailable("Take-off speeds (V1/VR/V2) depend on weight, runway, configuration and conditions; compute them with the add-on's own performance tool."),
    mach: unavailable("Not applicable at take-off."),
    tas: unavailable("Not applicable at take-off."),
    gs: unavailable("Not provided at the runway."),
    vs: unavailable("Start of profile."),
    oatC: null,
    windDir: null,
    windSpdKt: null,
    airway: null,
  });
  let skipped = 0;
  for (const f of plan.navlog) {
    const p = fixToPoint(f);
    if (!p) { skipped++; continue; }
    if (p.distNm < points[points.length - 1].distNm) { skipped++; continue; }
    points.push(p);
  }
  if (skipped) warnings.push(`${skipped} navlog fix(es) without altitude or cumulative distance were omitted from the graph.`);
  const last = points[points.length - 1];
  const destIdent = plan.destination.icao;
  if (last.kind !== "origin" && destIdent && last.ident === destIdent) {
    last.kind = "destination";
    last.altFt = e1 ?? last.altFt;
  } else {
    const dist = plan.routeDistanceNm !== null && plan.routeDistanceNm > last.distNm ? plan.routeDistanceNm : last.distNm;
    points.push({
      key: "destination",
      ident: destIdent ?? "ARR",
      name: plan.destination.name,
      kind: "destination",
      stage: "DSC",
      distNm: dist,
      altFt: elev1,
      timeSec: plan.times.estTimeEnrouteSec,
      ias: unavailable("Approach speed depends on landing weight and configuration."),
      mach: unavailable("Not applicable."),
      tas: unavailable("Not applicable."),
      gs: unavailable("Not provided."),
      vs: unavailable("—"),
      oatC: null,
      windDir: null,
      windSpdKt: null,
      airway: null,
    });
    if (plan.navlog.length) warnings.push("The navlog does not end at the destination airport; the final point is placed at the OFP route distance / time.");
  }

  // vertical speeds on each segment
  const VS_METHOD = "Δaltitude ÷ Δelapsed time between consecutive SimBrief navlog fixes (segment average).";
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    if (a.timeSec === null || b.timeSec === null) { b.vs = unavailable("Elapsed time missing for this segment."); continue; }
    const dt = b.timeSec - a.timeSec;
    if (dt <= 0) { b.vs = unavailable("Zero or negative elapsed time on this segment."); continue; }
    const vs = ((b.altFt - a.altFt) / dt) * 60;
    b.vs = estimated(Math.round(vs / 10) * 10, "fpm", VS_METHOD, [`${a.ident} → ${b.ident}`, `Δalt ${fmt(b.altFt - a.altFt)} ft`, `Δt ${fmt(dt)} s`], {
      limitations: ["Segment average from planned waypoint data; actual vertical speed varies within the segment."],
    });
  }
  methods.add(VS_METHOD);

  const totalDist = points[points.length - 1].distNm;
  const maxAlt = Math.max(...points.map((p) => p.altFt));

  // ---------------- TOC / TOD ----------------
  let tocIdx = points.findIndex((p) => p.ident === "TOC");
  let todIdx = points.findIndex((p) => p.ident === "TOD");
  if (tocIdx < 0) {
    const crz = points.findIndex((p) => p.stage === "CRZ");
    tocIdx = crz > 0 ? crz : points.findIndex((p) => p.altFt === maxAlt);
    warnings.push("Top of climb derived from navlog stages/altitudes (no TOC fix in OFP).");
  }
  if (todIdx < 0) {
    let lastCrz = -1;
    points.forEach((p, i) => { if (p.stage === "CRZ") lastCrz = i; });
    if (lastCrz < 0) for (let i = points.length - 1; i >= 0; i--) if (points[i].altFt === maxAlt) { lastCrz = i; break; }
    todIdx = Math.max(lastCrz, tocIdx);
    warnings.push("Top of descent derived from navlog stages/altitudes (no TOD fix in OFP).");
  }
  if (todIdx < tocIdx) todIdx = tocIdx;
  const toc = points[tocIdx], tod = points[todIdx];

  // ---------------- schedules ----------------
  const climbSchedule = parseSpeedSchedule(plan.climbProfile, "climb", "climb_profile");
  const descentSchedule = parseSpeedSchedule(plan.descentProfile, "descent", "descent_profile");
  if (num(climbSchedule.crossoverFt) !== null || num(descentSchedule.crossoverFt) !== null)
    methods.add("Crossover altitude: ISA pressure altitude at which CAS = Mach (compressible flow).");

  // ---------------- boundaries ----------------
  const lastIdx = points.length - 1;
  type B = { dist: number; time: number | null; alt: number; timeEst: boolean };
  const at = (c: Cross | null, alt: number): B | null => (c ? { dist: c.distNm, time: c.timeSec, alt, timeEst: c.timeEstimated } : null);
  const ptB = (p: ProfilePoint): B => ({ dist: p.distNm, time: p.timeSec, alt: p.altFt, timeEst: false });

  const tocAlt = toc.altFt, todAlt = tod.altFt;
  const b: Partial<Record<PhaseId | "end", B | null>> = {};
  b.takeoff = ptB(points[0]);
  const tkEnd = elev0 + 1500 < tocAlt ? at(crossing(points, elev0 + 1500, 1, tocIdx, "up"), elev0 + 1500) : null;
  b.initial_climb = tkEnd;
  b.climb = 10000 > elev0 + 1500 && 10000 < tocAlt ? at(crossing(points, 10000, 1, tocIdx, "up"), 10000) : null;
  b.cruise = ptB(toc);
  const descX = num(descentSchedule.crossoverFt);
  b.initial_descent = ptB(tod);
  b.descent = descX !== null && descX < todAlt && descX > 10000 ? at(crossing(points, descX, todIdx + 1, lastIdx, "down"), descX) : null;
  if (!b.descent) b.descent = null;
  const below10 = 10000 < todAlt && 10000 > elev1 + 3000 ? at(crossing(points, 10000, todIdx + 1, lastIdx, "down"), 10000) : null;
  b.approach = below10;
  b.final_approach = elev1 + 3000 < todAlt ? at(crossing(points, elev1 + 3000, todIdx + 1, lastIdx, "down"), elev1 + 3000) : null;
  b.landing = elev1 + 1000 < todAlt ? at(crossing(points, elev1 + 1000, todIdx + 1, lastIdx, "down"), elev1 + 1000) : null;
  b.end = ptB(points[lastIdx]);

  // If no initial-descent crossover, the "descent" phase starts at TOD.
  const starts: { id: PhaseId; at: B }[] = [];
  const pushStart = (id: PhaseId, v: B | null | undefined) => { if (v) starts.push({ id, at: v }); };
  pushStart("takeoff", b.takeoff);
  pushStart("initial_climb", b.initial_climb);
  pushStart("climb", b.climb);
  pushStart("cruise", b.cruise);
  if (b.descent) { pushStart("initial_descent", b.initial_descent); pushStart("descent", b.descent); }
  else pushStart("descent", b.initial_descent);
  pushStart("approach", b.approach);
  pushStart("final_approach", b.final_approach);
  pushStart("landing", b.landing);

  const phaseShells: Omit<Phase, "refs" | "configuration" | "events">[] = [];
  for (let i = 0; i < starts.length; i++) {
    const s = starts[i].at;
    const e = i + 1 < starts.length ? starts[i + 1].at : b.end!;
    if (e.dist - s.dist <= 0 && starts[i].id !== "cruise") continue;
    const meta = PHASE_META[starts[i].id];
    phaseShells.push({
      id: starts[i].id,
      name: meta.name,
      color: meta.color,
      rule: meta.rule,
      startDist: s.dist,
      endDist: e.dist,
      startAlt: s.alt,
      endAlt: e.alt,
      startTime: s.time,
      endTime: e.time,
    });
  }

  const pointsIn = (s: { startDist: number; endDist: number }, inclusiveStart = false) =>
    points.filter((p) => (inclusiveStart ? p.distNm >= s.startDist : p.distNm > s.startDist) && p.distNm <= s.endDist);

  const avgVs = (s: { startAlt: number; endAlt: number; startTime: number | null; endTime: number | null; name: string }): ReliableValue => {
    if (s.startTime === null || s.endTime === null || s.endTime <= s.startTime) return unavailable("Phase timing unavailable.");
    const v = ((s.endAlt - s.startAlt) / (s.endTime - s.startTime)) * 60;
    return estimated(Math.round(v / 10) * 10, "fpm", "Phase average: altitude change ÷ elapsed time between phase boundaries (navlog times, linearly interpolated at boundaries).", [
      `${fmt(s.startAlt)} → ${fmt(s.endAlt)} ft`,
      `${fmt((s.endTime - s.startTime) / 60, 1)} min`,
    ], { limitations: ["Average over the whole phase; not an aircraft vertical-speed target."] });
  };

  const altRv = (lo: number, hi: number, approx: boolean): ReliableValue =>
    approx
      ? estimated(Math.round(Math.min(lo, hi)), "ft", "Phase boundary altitude (display convention) / navlog altitudes.", [], { valueMax: Math.round(Math.max(lo, hi)) } as Partial<ReliableValue>)
      : verified(Math.round(Math.min(lo, hi)), "ft", SIMBRIEF_SOURCE("navlog.fix[].altitude_feet"), { valueMax: Math.round(Math.max(lo, hi)) } as Partial<ReliableValue>);

  // ---------------- events ----------------
  const events: FlightEvent[] = [];
  let evN = 0;
  const ev = (e: Omit<FlightEvent, "id">) => { events.push({ ...e, id: `ev${++evN}` }); };
  const phaseAt = (dist: number, preferLater = false): PhaseId => {
    const ps = phaseShells.filter((p) => dist >= p.startDist - 1e-6 && dist <= p.endDist + 1e-6);
    return (preferLater ? ps[ps.length - 1] : ps[0])?.id ?? "cruise";
  };
  const timeRv = (t: number | null, est: boolean, ref: string): ReliableValue =>
    t === null
      ? unavailable("Elapsed time not available in the navlog.")
      : est
        ? estimated(Math.round(t), "s", "Linear interpolation of navlog elapsed time between the surrounding fixes.", [ref])
        : verified(Math.round(t), "s", SIMBRIEF_SOURCE(ref));

  ev({ phaseId: "takeoff", kind: "milestone", title: "Take-off", detail: `Departure ${plan.origin.icao ?? "?"}${plan.origin.runway ? ` runway ${plan.origin.runway}` : ""}.`, distNm: 0, altFt: elev0, timeSec: 0, aircraftSpecific: false });
  if (b.climb) ev({ phaseId: "climb", kind: "transition", title: "10,000 ft (climb)", detail: `Crossing 10,000 ft at ${fmt(b.climb.dist)} NM. Planned IAS below/above: ${climbSchedule.iasLow.value ?? "—"} / ${climbSchedule.ias.value ?? "—"} kt (SimBrief schedule).`, distNm: b.climb.dist, altFt: 10000, timeSec: b.climb.time, rv: timeRv(b.climb.time, b.climb.timeEst, "navlog elapsed time"), aircraftSpecific: false });
  const climbX = num(climbSchedule.crossoverFt);
  if (climbX !== null && climbX < tocAlt && climbX > elev0) {
    const c = crossing(points, climbX, 1, tocIdx, "up");
    if (c) ev({ phaseId: phaseAt(c.distNm), kind: "transition", title: "IAS → Mach transition (climb)", detail: `Estimated crossover at FL${Math.round(climbX / 100)}: ${climbSchedule.ias.value} kt = M${num(climbSchedule.mach)!.toFixed(2)}. Above this altitude the climb is flown at Mach.`, distNm: c.distNm, altFt: climbX, timeSec: c.timeSec, rv: climbSchedule.crossoverFt, aircraftSpecific: false });
  }
  ev({ phaseId: "cruise", kind: "milestone", title: "Top of climb", detail: `TOC at ${fmt(toc.altFt)} ft, ${fmt(toc.distNm)} NM from departure.`, distNm: toc.distNm, altFt: toc.altFt, timeSec: toc.timeSec, rv: timeRv(toc.timeSec, false, `navlog ${toc.ident}.time_total`), aircraftSpecific: false });
  // step climbs / descents in cruise
  for (let i = tocIdx + 1; i <= todIdx; i++) {
    const d = points[i].altFt - points[i - 1].altFt;
    if (Math.abs(d) >= 500)
      ev({ phaseId: "cruise", kind: "transition", title: d > 0 ? "Step climb" : "Step descent", detail: `${fmt(points[i - 1].altFt)} → ${fmt(points[i].altFt)} ft at ${points[i].ident} (SimBrief plan).`, distNm: points[i].distNm, altFt: points[i].altFt, timeSec: points[i].timeSec, rv: verified(points[i].altFt, "ft", SIMBRIEF_SOURCE(`navlog ${points[i].ident}.altitude_feet`)), aircraftSpecific: false });
  }
  ev({ phaseId: b.descent ? "initial_descent" : "descent", kind: "milestone", title: "Top of descent", detail: `TOD at ${fmt(tod.altFt)} ft, ${fmt(totalDist - tod.distNm)} NM before arrival.`, distNm: tod.distNm, altFt: tod.altFt, timeSec: tod.timeSec, rv: timeRv(tod.timeSec, false, `navlog ${tod.ident}.time_total`), aircraftSpecific: false });
  if (b.descent) ev({ phaseId: "descent", kind: "transition", title: "Mach → IAS transition (descent)", detail: `Estimated crossover at FL${Math.round(descX! / 100)}: M${num(descentSchedule.mach)!.toFixed(2)} = ${descentSchedule.ias.value} kt. Below this altitude the descent is flown at IAS.`, distNm: b.descent.dist, altFt: descX!, timeSec: b.descent.time, rv: descentSchedule.crossoverFt, aircraftSpecific: false });
  if (b.approach) ev({ phaseId: "approach", kind: "transition", title: "10,000 ft (descent)", detail: `Crossing 10,000 ft ${fmt(totalDist - b.approach.dist)} NM before arrival. Planned IAS below 10,000 ft: ${descentSchedule.iasLow.value ?? "—"} kt (SimBrief schedule).`, distNm: b.approach.dist, altFt: 10000, timeSec: b.approach.time, rv: timeRv(b.approach.time, b.approach.timeEst, "navlog elapsed time"), aircraftSpecific: false });
  // transition altitude / level (airport data from the OFP)
  if (plan.origin.transitionAltFt !== null && plan.origin.transitionAltFt < tocAlt) {
    const c = crossing(points, plan.origin.transitionAltFt, 1, tocIdx, "up");
    if (c) ev({ phaseId: phaseAt(c.distNm), kind: "restriction", title: `Transition altitude ${fmt(plan.origin.transitionAltFt)} ft`, detail: "Altimeter setting change from QNH to standard (1013 hPa / 29.92 inHg). Source: departure airport data in the OFP.", distNm: c.distNm, altFt: plan.origin.transitionAltFt, timeSec: c.timeSec, rv: verified(plan.origin.transitionAltFt, "ft", SIMBRIEF_SOURCE("origin.trans_alt")), aircraftSpecific: false });
  }
  if (plan.destination.transitionLevelFt !== null && plan.destination.transitionLevelFt < todAlt) {
    const c = crossing(points, plan.destination.transitionLevelFt, todIdx + 1, lastIdx, "down");
    if (c) ev({ phaseId: phaseAt(c.distNm, true), kind: "restriction", title: `Transition level FL${Math.round(plan.destination.transitionLevelFt / 100)}`, detail: "Altimeter setting change from standard to QNH. Source: arrival airport data in the OFP.", distNm: c.distNm, altFt: plan.destination.transitionLevelFt, timeSec: c.timeSec, rv: verified(plan.destination.transitionLevelFt, "ft", SIMBRIEF_SOURCE("destination.trans_level")), aircraftSpecific: false });
  }
  ev({ phaseId: "landing", kind: "milestone", title: "Landing", detail: `Arrival ${plan.destination.icao ?? "?"}${plan.destination.runway ? ` runway ${plan.destination.runway}` : ""}.`, distNm: totalDist, altFt: elev1, timeSec: points[lastIdx].timeSec, aircraftSpecific: false });

  // ---------------- aircraft limit checks ----------------
  const vmo = dbFirst(aircraft, "vmo"), mmo = dbFirst(aircraft, "mmo"), maxAltRv = dbFirst(aircraft, "max_alt");
  if (vmo) {
    const over = points.filter((p) => num(p.ias) !== null && num(p.ias)! > (vmo.value as number));
    if (over.length) {
      warnings.push(`Planned IAS exceeds the verified VMO (${vmo.value} kt) at ${over.map((p) => p.ident).join(", ")}.`);
      for (const p of over) ev({ phaseId: phaseAt(p.distNm), kind: "warning", title: "IAS above VMO", detail: `${p.ident}: ${p.ias.value} kt > VMO ${vmo.value} kt.`, distNm: p.distNm, altFt: p.altFt, timeSec: p.timeSec, rv: vmo, aircraftSpecific: true });
    }
  }
  if (mmo) {
    const over = points.filter((p) => num(p.mach) !== null && num(p.mach)! > (mmo.value as number));
    if (over.length) warnings.push(`Planned Mach exceeds the verified MMO (M${mmo.value}) at ${over.map((p) => p.ident).join(", ")}.`);
  }
  if (maxAltRv && maxAlt > (maxAltRv.value as number)) warnings.push(`Planned altitude ${fmt(maxAlt)} ft exceeds the verified maximum operating altitude (${fmt(maxAltRv.value as number)} ft).`);

  // ---------------- per-phase references ----------------
  const configFor: Partial<Record<PhaseId, PerfKey[]>> = {
    takeoff: ["takeoff_config"],
    initial_climb: ["flap_retraction", "climb_vs"],
    climb: ["climb_ias", "climb_mach", "climb_vs"],
    cruise: ["cruise_mach"],
    initial_descent: ["descent_mach", "descent_vs"],
    descent: ["descent_ias", "descent_vs"],
    approach: ["approach_config", "vfe", "vlo_ext", "vle"],
    final_approach: ["approach_config", "vref_note", "vfe", "vle"],
    landing: ["landing_config", "vref_note"],
  };

  const wUnit = plan.units ?? "";
  const weightRv = (v: number | null, field: string): ReliableValue =>
    v !== null ? verified(v, wUnit, SIMBRIEF_SOURCE(field)) : unavailable(`${field} not in OFP.`);
  const vrefUnavailable = unavailable(
    `Approach/landing speeds depend on landing weight${plan.weights.estLdw !== null ? ` (OFP estimate ${fmt(plan.weights.estLdw)} ${wUnit})` : ""}, flap configuration, wind additives and runway conditions. No verified speed reference is stored for this aircraft — use the add-on's FMS/EFB.`,
  );

  const phases: Phase[] = phaseShells.map((s) => {
    const inPts = pointsIn(s, s.id === "cruise");
    const refs: Ref[] = [];
    const approxBounds = s.id !== "cruise";
    refs.push({ label: "Altitude", rv: altRv(s.startAlt, s.endAlt, approxBounds) });
    const iasR = rangeRv(inPts.filter((p) => p.kind === "fix").map((p) => p.ias), "kt");
    const machR = rangeRv(inPts.filter((p) => p.kind === "fix").map((p) => p.mach), "M", 3);
    const tasR = rangeRv(inPts.filter((p) => p.kind === "fix").map((p) => p.tas), "kt");
    const gsR = rangeRv(inPts.filter((p) => p.kind === "fix").map((p) => p.gs), "kt");
    switch (s.id) {
      case "takeoff":
        refs.push({ label: "Departure runway", rv: plan.origin.runway ? verified(plan.origin.runway, "", SIMBRIEF_SOURCE("origin.plan_rwy")) : unavailable("origin.plan_rwy not in OFP.") });
        refs.push({ label: "Departure elevation", rv: e0 !== null ? verified(e0, "ft", SIMBRIEF_SOURCE("origin.elevation")) : unavailable("origin.elevation not in OFP.") });
        refs.push({ label: "Est. take-off weight", rv: weightRv(plan.weights.estTow, "weights.est_tow") });
        refs.push({ label: "V1 / VR / V2", rv: unavailable("Take-off speeds depend on weight, runway, flap setting, temperature and wind; FLIGHT PROFILE does not compute them. Use the add-on's performance tool.") });
        break;
      case "initial_climb":
      case "climb":
        refs.push({ label: "Planned IAS (navlog)", rv: iasR });
        if (s.id === "climb") refs.push({ label: "Planned Mach (navlog)", rv: machR });
        refs.push({ label: s.id === "climb" ? "Climb schedule IAS" : "Climb schedule IAS < FL100", rv: s.id === "climb" ? climbSchedule.ias : climbSchedule.iasLow });
        if (s.id === "climb") {
          refs.push({ label: "Climb schedule Mach", rv: climbSchedule.mach });
          refs.push({ label: "Crossover altitude", rv: climbSchedule.crossoverFt });
          refs.push({ label: "TAS at TOC", rv: toc.tas });
        }
        refs.push({ label: "Avg vertical speed", rv: avgVs(s) });
        break;
      case "cruise": {
        const crzAlts = [...new Set(inPts.map((p) => p.altFt))].sort((a, b) => a - b);
        refs.push({ label: "Initial cruise altitude", rv: plan.initialAltitudeFt !== null ? verified(plan.initialAltitudeFt, "ft", SIMBRIEF_SOURCE("general.initial_altitude")) : unavailable("general.initial_altitude not in OFP.") });
        if (crzAlts.length > 1) refs.push({ label: "Cruise levels", rv: verified(crzAlts.map((a) => `FL${Math.round(a / 100)}`).join(" → "), "", SIMBRIEF_SOURCE("navlog altitudes between TOC and TOD")) });
        refs.push({ label: "Cruise Mach (navlog)", rv: machR });
        refs.push({ label: "Cruise TAS (navlog)", rv: tasR });
        refs.push({ label: "Ground speed (navlog)", rv: gsR });
        refs.push({ label: "Cruise profile", rv: plan.cruiseProfile ? verified(plan.cruiseProfile, "", SIMBRIEF_SOURCE("general.cruise_profile")) : unavailable("general.cruise_profile not in OFP.") });
        refs.push({ label: "Cost index", rv: plan.costIndex ? verified(plan.costIndex, "", SIMBRIEF_SOURCE("general.costindex")) : unavailable("general.costindex not in OFP.") });
        refs.push({ label: "Cruise distance", rv: estimated(Math.round(s.endDist - s.startDist), "NM", "TOD cumulative distance − TOC cumulative distance (navlog).", []) });
        if (s.startTime !== null && s.endTime !== null) refs.push({ label: "Cruise time", rv: estimated(Math.round((s.endTime - s.startTime) / 60), "min", "TOD − TOC elapsed time (navlog).", []) });
        refs.push({ label: "Avg wind component", rv: plan.avgWindComponentKt !== null ? verified(plan.avgWindComponentKt, "kt", SIMBRIEF_SOURCE("general.avg_wind_comp"), { conditions: "Positive = tailwind" }) : unavailable("Not in OFP.") });
        break;
      }
      case "initial_descent":
      case "descent":
        if (s.id === "initial_descent") {
          refs.push({ label: "Planned Mach (navlog)", rv: machR });
          refs.push({ label: "Descent schedule Mach", rv: descentSchedule.mach });
          refs.push({ label: "Crossover altitude", rv: descentSchedule.crossoverFt });
        } else {
          refs.push({ label: "Planned IAS (navlog)", rv: iasR });
          refs.push({ label: "Descent schedule IAS", rv: descentSchedule.ias });
          if (!b.descent) refs.push({ label: "Descent schedule Mach", rv: descentSchedule.mach });
        }
        refs.push({ label: "Avg vertical speed", rv: avgVs(s) });
        refs.push({ label: "Distance TOD → arrival", rv: estimated(Math.round(totalDist - tod.distNm), "NM", "Total navlog distance − TOD cumulative distance.", []) });
        break;
      case "approach":
        refs.push({ label: "Planned IAS (navlog)", rv: iasR });
        refs.push({ label: "Descent schedule IAS < FL100", rv: descentSchedule.iasLow });
        refs.push({ label: "Avg vertical speed", rv: avgVs(s) });
        refs.push({ label: "Est. landing weight", rv: weightRv(plan.weights.estLdw, "weights.est_ldw") });
        break;
      case "final_approach":
        refs.push({ label: "Approach speed (VAPP/VREF)", rv: vrefUnavailable });
        refs.push({ label: "Avg vertical speed", rv: avgVs(s) });
        refs.push({ label: "Arrival runway", rv: plan.destination.runway ? verified(plan.destination.runway, "", SIMBRIEF_SOURCE("destination.plan_rwy")) : unavailable("destination.plan_rwy not in OFP.") });
        break;
      case "landing":
        refs.push({ label: "Landing speed reference", rv: vrefUnavailable });
        refs.push({ label: "Arrival elevation", rv: e1 !== null ? verified(e1, "ft", SIMBRIEF_SOURCE("destination.elevation")) : unavailable("destination.elevation not in OFP.") });
        refs.push({ label: "Est. landing weight", rv: weightRv(plan.weights.estLdw, "weights.est_ldw") });
        break;
    }

    const configuration: Ref[] = [];
    for (const k of configFor[s.id] ?? []) configuration.push(...dbAll(aircraft, k));
    const relevantKeys = (configFor[s.id] ?? []).filter((k) => PERF_KEYS[k].kind === "text" || k === "vfe");
    if (relevantKeys.length && !configuration.some((c) => c.rv.status === "VERIFIED"))
      configuration.push({ label: "Configuration reference", rv: noDb("configuration reference", aircraft) });
    for (const c of configuration)
      if (c.rv.status === "VERIFIED")
        ev({ phaseId: s.id, kind: c.label.startsWith("VFE") || c.label.startsWith("VL") ? "limit" : "configuration", title: c.label, detail: `${c.rv.value}${c.rv.unit ? " " + c.rv.unit : ""}${c.rv.conditions ? ` (${c.rv.conditions})` : ""} — simulator reference information.`, distNm: null, altFt: null, timeSec: null, rv: c.rv, aircraftSpecific: true });
    return { ...s, refs, configuration, events: [] };
  });
  // notes that apply globally
  for (const n of dbAll(aircraft, "procedure_note"))
    ev({ phaseId: "cruise", kind: "configuration", title: n.label, detail: String(n.rv.value), distNm: null, altFt: null, timeSec: null, rv: n.rv, aircraftSpecific: true });

  // assign events to phases (events with a distance follow the phase they fall in)
  for (const e of events) {
    if (e.distNm !== null && !phases.some((p) => p.id === e.phaseId)) e.phaseId = phaseAt(e.distNm);
    phases.find((p) => p.id === e.phaseId)?.events.push(e);
  }
  events.sort((a, b) => (a.distNm ?? Infinity) - (b.distNm ?? Infinity));

  // ---------------- progression rows ----------------
  const rows: ProgressionRow[] = [];
  const cfgText = (p: Phase) => {
    const v = p.configuration.filter((c) => c.rv.status === "VERIFIED");
    return v.length ? v.map((c) => `${c.label}: ${c.rv.value}${c.rv.unit ? " " + c.rv.unit : ""}`).join("; ") : "Not available (no verified reference)";
  };
  for (const p of phases) {
    const find = (l: string) => p.refs.find((r) => r.label.startsWith(l))?.rv;
    const inPts = pointsIn(p, p.id === "cruise").filter((x) => x.kind === "fix");
    rows.push({
      id: `row-${p.id}`,
      phaseId: p.id,
      label: p.name,
      type: "phase",
      distNm: p.startDist,
      timeSec: p.startTime,
      altitude: p.refs[0].rv,
      ias: find("Planned IAS") ?? (p.id === "takeoff" || p.id === "final_approach" || p.id === "landing" ? find("V1") ?? find("Approach") ?? find("Landing") ?? unavailable("—") : rangeRv(inPts.map((x) => x.ias), "kt")),
      mach: find("Planned Mach") ?? find("Cruise Mach") ?? rangeRv(inPts.map((x) => x.mach), "M", 3),
      tas: find("Cruise TAS") ?? rangeRv(inPts.map((x) => x.tas), "kt"),
      gs: find("Ground speed") ?? rangeRv(inPts.map((x) => x.gs), "kt"),
      vs: find("Avg vertical") ?? unavailable(p.id === "cruise" ? "Level flight except step climbs." : "Phase timing unavailable."),
      configuration: cfgText(p),
      configurationStatus: p.configuration.some((c) => c.rv.status === "VERIFIED") ? "VERIFIED" : "UNAVAILABLE",
      events: p.events.map((e) => e.title),
      details: [...p.refs, ...p.configuration],
    });
  }
  for (const e of events) {
    if (e.distNm === null || !["Top of climb", "Top of descent", "Step climb", "Step descent", "IAS → Mach transition (climb)", "Mach → IAS transition (descent)"].includes(e.title)) continue;
    const near = points.reduce((best, p) => (Math.abs(p.distNm - e.distNm!) < Math.abs(best.distNm - e.distNm!) ? p : best), points[0]);
    const exact = Math.abs(near.distNm - e.distNm) < 0.01;
    rows.push({
      id: `row-${e.id}`,
      phaseId: e.phaseId,
      label: e.title === "IAS → Mach transition (climb)" ? "Climb transition" : e.title === "Mach → IAS transition (descent)" ? "Descent transition" : e.title,
      type: "milestone",
      distNm: e.distNm,
      timeSec: e.timeSec,
      altitude: e.title.includes("transition") ? (e.rv as ReliableValue) : verified(Math.round(e.altFt ?? 0), "ft", SIMBRIEF_SOURCE("navlog altitude")),
      ias: e.title.includes("transition (climb)") ? climbSchedule.ias : e.title.includes("transition (descent)") ? descentSchedule.ias : exact ? near.ias : unavailable("Between navlog fixes."),
      mach: e.title.includes("transition (climb)") ? climbSchedule.mach : e.title.includes("transition (descent)") ? descentSchedule.mach : exact ? near.mach : unavailable("Between navlog fixes."),
      tas: exact ? near.tas : unavailable("Between navlog fixes."),
      gs: exact ? near.gs : unavailable("Between navlog fixes."),
      vs: exact ? near.vs : unavailable("Between navlog fixes."),
      configuration: "—",
      configurationStatus: "UNAVAILABLE",
      events: [e.detail],
      details: e.rv ? [{ label: e.title, rv: e.rv }] : [],
    });
  }
  rows.sort((a, b) => a.distNm - b.distNm || (a.type === "phase" ? -1 : 1));

  // ---------------- timeline ----------------
  const off = plan.times.schedOff;
  const clock = (elapsed: ReliableValue): ReliableValue => {
    const e = num(elapsed);
    if (off === null) return unavailable("Scheduled take-off time (times.sched_off) not in OFP.");
    if (e === null) return unavailable("Elapsed time unavailable.");
    return elapsed.status === "VERIFIED"
      ? verified(off + e, "unix", SIMBRIEF_SOURCE("times.sched_off + navlog elapsed time"))
      : estimated(off + e, "unix", "Scheduled take-off time + interpolated elapsed time.", []);
  };
  const timeline: TimelineItem[] = [];
  const tl = (id: string, label: string, phaseId: PhaseId | null, elapsed: ReliableValue, distNm: number | null, altFt: number | null, clockOverride?: ReliableValue) =>
    timeline.push({ id, label, phaseId, elapsed, clockUtc: clockOverride ?? clock(elapsed), distNm, altFt });
  if (plan.times.schedOut !== null && off !== null)
    tl("out", "Departure (off-block)", null, verified(plan.times.schedOut - off, "s", SIMBRIEF_SOURCE("times.sched_out")), 0, elev0, verified(plan.times.schedOut, "unix", SIMBRIEF_SOURCE("times.sched_out")));
  else tl("out", "Departure (off-block)", null, unavailable("times.sched_out not in OFP."), 0, elev0, unavailable("times.sched_out not in OFP."));
  tl("off", "Take-off", "takeoff", verified(0, "s", SIMBRIEF_SOURCE("navlog elapsed-time origin")), 0, elev0, off !== null ? verified(off, "unix", SIMBRIEF_SOURCE("times.sched_off")) : unavailable("times.sched_off not in OFP."));
  for (const p of phases) {
    if (p.id === "takeoff") continue;
    const tE = p.startTime;
    const isFix = points.some((x) => Math.abs(x.distNm - p.startDist) < 0.01 && x.timeSec === tE);
    tl(`ph-${p.id}`, `${p.name} begins`, p.id, tE === null ? unavailable("Timing unavailable.") : isFix ? verified(Math.round(tE), "s", SIMBRIEF_SOURCE("navlog time_total")) : estimated(Math.round(tE), "s", "Linear interpolation of navlog elapsed time at the phase boundary.", []), p.startDist, p.startAlt);
  }
  tl("toc", "Top of climb", "cruise", toc.timeSec !== null ? verified(toc.timeSec, "s", SIMBRIEF_SOURCE(`navlog ${toc.ident}.time_total`)) : unavailable("No elapsed time at TOC."), toc.distNm, toc.altFt);
  tl("tod", "Top of descent", b.descent ? "initial_descent" : "descent", tod.timeSec !== null ? verified(tod.timeSec, "s", SIMBRIEF_SOURCE(`navlog ${tod.ident}.time_total`)) : unavailable("No elapsed time at TOD."), tod.distNm, tod.altFt);
  const endT = points[lastIdx].timeSec;
  tl("on", "Landing", "landing", endT !== null ? verified(endT, "s", SIMBRIEF_SOURCE("navlog destination time_total")) : unavailable("No elapsed time at destination."), totalDist, elev1, plan.times.schedOn !== null ? verified(plan.times.schedOn, "unix", SIMBRIEF_SOURCE("times.sched_on")) : undefined);
  if (plan.times.schedIn !== null && off !== null)
    tl("in", "Arrival (on-block)", null, verified(plan.times.schedIn - off, "s", SIMBRIEF_SOURCE("times.sched_in")), totalDist, elev1, verified(plan.times.schedIn, "unix", SIMBRIEF_SOURCE("times.sched_in")));
  timeline.sort((a, b) => (num(a.elapsed) ?? Infinity) - (num(b.elapsed) ?? Infinity) || (a.distNm ?? 0) - (b.distNm ?? 0));

  // ---------------- summary / limits ----------------
  const s = (label: string, v: string | number | null, field: string, unit = ""): Ref => ({ label, rv: v !== null && v !== "" ? verified(v, unit, SIMBRIEF_SOURCE(field)) : unavailable(`${field} not in OFP.`) });
  const summary: Ref[] = [
    s("Flight", plan.airline || plan.flightNumber ? `${plan.airline ?? ""}${plan.flightNumber ?? ""}` : null, "general.icao_airline + flight_number"),
    s("Departure", plan.origin.icao, "origin.icao_code"),
    s("Arrival", plan.destination.icao, "destination.icao_code"),
    s("Alternate", plan.alternate?.icao ?? null, "alternate.icao_code"),
    s("Aircraft (OFP)", plan.aircraft.icao, "aircraft.icaocode"),
    s("Registration", plan.aircraft.registration, "aircraft.reg"),
    s("Route distance", plan.routeDistanceNm, "general.route_distance", "NM"),
    s("Initial altitude", plan.initialAltitudeFt, "general.initial_altitude", "ft"),
    s("Trip time", plan.times.estTimeEnrouteSec !== null ? Math.round(plan.times.estTimeEnrouteSec / 60) : null, "times.est_time_enroute", "min"),
  ];
  const limits: Ref[] = [];
  for (const k of ["vmo", "mmo", "max_alt", "vle", "vlo_ext", "vlo_ret", "vfe"] as PerfKey[]) {
    const all = dbAll(aircraft, k);
    if (all.length) limits.push(...all);
    else limits.push({ label: PERF_KEYS[k].label, rv: noDb(PERF_KEYS[k].label.split(" — ")[0], aircraft) });
  }
  const cruise = phases.find((p) => p.id === "cruise")?.refs ?? [];

  // ---------------- sources ----------------
  const srcMap = new Map<string, SourceRef>();
  const addSrc = (rv?: ReliableValue) => {
    if (rv?.source) {
      const key = rv.source.title === "SimBrief OFP (imported)" ? rv.source.title : `${rv.source.title}|${rv.source.reference ?? ""}`;
      if (!srcMap.has(key)) srcMap.set(key, rv.source.title === "SimBrief OFP (imported)" ? { title: rv.source.title, reference: `OFP ${plan.ofpId ?? "(no request id)"}, imported ${plan.importedAt.slice(0, 10)}` } : rv.source);
    }
  };
  phases.forEach((p) => [...p.refs, ...p.configuration].forEach((r) => addSrc(r.rv)));
  limits.forEach((r) => addSrc(r.rv));
  points.forEach((p) => addSrc(p.ias));

  if (plan.synthetic) warnings.unshift("SYNTHETIC TEST FIXTURE: this plan is demonstration data, not a real SimBrief OFP.");
  if (plan.corrections.length) warnings.push(`${plan.corrections.length} field(s) were manually corrected on the confirmation screen; see the flight summary.`);

  return {
    engineVersion: ENGINE_VERSION,
    generatedAt: new Date().toISOString(),
    planId: plan.id,
    aircraftLabel: aircraft?.label ?? "No aircraft selected",
    simulator: simulatorName,
    summary,
    points,
    phases,
    events,
    rows,
    timeline,
    climbSchedule,
    descentSchedule,
    cruise,
    limits,
    warnings,
    sources: [...srcMap.values()],
    methods: [...methods],
    maxAltFt: maxAlt,
    totalDistNm: totalDist,
  };
}
