/**
 * GeoFS flight-plan export.
 *
 * Produces the waypoint-array JSON that GeoFS's native flight-plan import reads:
 *   [{ "ident", "type", "lat", "lon", "alt" [, "heading"] }, ...]
 * with types DPT (departure), WPT, VOR, FIX (T_O_C / T_O_D) and DST (destination).
 * The layout mirrors a GeoFS plan file known to load (LFPG → OMDB reference):
 * airports at alt 0 with a runway heading, coordinates to 5 decimals, altitude in feet.
 */
import type { FlightPlan } from "../simbrief/types";

export interface GeofsPoint {
  ident: string;
  type: "DPT" | "WPT" | "VOR" | "FIX" | "DST";
  lat: number;
  lon: number;
  alt: number;
  heading?: number;
}

export interface GeofsResult {
  points: GeofsPoint[];
  warnings: string[];
  fileName: string;
}

const r5 = (n: number) => Math.round(n * 1e5) / 1e5;

/** Runway heading: SimBrief true course if present, otherwise designator × 10 (approximate). */
function runwayHeading(rwy: string | null, trueHeading: number | null, label: string, warnings: string[]): number | undefined {
  if (trueHeading !== null) return Math.round(trueHeading) % 360 || 360;
  const m = rwy?.match(/^(\d{1,2})/);
  if (m) {
    const n = Number(m[1]);
    if (n >= 1 && n <= 36) {
      warnings.push(`${label} runway heading estimated from the designator ${rwy} (${n * 10}°); the OFP has no runway true course. The real heading can differ by a few degrees.`);
      return n * 10;
    }
  }
  warnings.push(`${label} runway is unknown, so no heading was written for it.`);
  return undefined;
}

export class GeofsExportError extends Error {}

export function toGeofs(plan: FlightPlan): GeofsResult {
  const warnings: string[] = [];
  const o = plan.origin, d = plan.destination;
  if (!o.icao || o.lat === null || o.lon === null) throw new GeofsExportError("The departure airport or its coordinates (origin.pos_lat / pos_long) are missing from the OFP.");
  if (!d.icao || d.lat === null || d.lon === null) throw new GeofsExportError("The arrival airport or its coordinates (destination.pos_lat / pos_long) are missing from the OFP.");

  const points: GeofsPoint[] = [];
  const dpt: GeofsPoint = { ident: o.icao, type: "DPT", lat: r5(o.lat), lon: r5(o.lon), alt: 0 };
  const hd = runwayHeading(o.runway, o.runwayTrueHeading, "Departure", warnings);
  if (hd !== undefined) dpt.heading = hd;
  points.push(dpt);

  let skipped = 0;
  for (const f of plan.navlog) {
    const t = (f.type ?? "").toLowerCase();
    if (t === "apt" && (f.ident === d.icao || f.ident === o.icao)) continue; // airports are written as DPT / DST
    if (f.lat === null || f.lon === null || f.altitudeFt === null) { skipped++; continue; }
    const isToc = f.ident === "TOC", isTod = f.ident === "TOD";
    points.push({
      ident: isToc ? "T_O_C" : isTod ? "T_O_D" : f.ident,
      type: isToc || isTod ? "FIX" : t === "vor" ? "VOR" : "WPT",
      lat: r5(f.lat),
      lon: r5(f.lon),
      alt: Math.round(f.altitudeFt),
    });
  }
  if (skipped) warnings.push(`${skipped} navlog point(s) without coordinates or altitude were left out.`);
  if (points.length === 1) throw new GeofsExportError("The OFP navigation log has no usable waypoints (coordinates and altitudes are required).");

  const dst: GeofsPoint = { ident: d.icao, type: "DST", lat: r5(d.lat), lon: r5(d.lon), alt: 0 };
  const ha = runwayHeading(d.runway, d.runwayTrueHeading, "Arrival", warnings);
  if (ha !== undefined) dst.heading = ha;
  points.push(dst);

  return { points, warnings, fileName: `${o.icao}-${d.icao}.json`.replace(/[^\w.-]/g, "_") };
}

/** Same compact one-line layout as the reference GeoFS file. */
export const geofsJson = (r: GeofsResult) => JSON.stringify(r.points);
