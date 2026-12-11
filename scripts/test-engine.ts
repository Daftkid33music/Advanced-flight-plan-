/* Engine / parser / atmosphere tests. Run: npm test */
import { readFileSync } from "fs";
import assert from "assert/strict";
import { casToMach, crossoverAltitudeFt, isaPressurePa, isaTemperatureK, machToCas, machToTas } from "../src/lib/atmosphere";
import { parseOfp, parseOfpText, OfpParseError } from "../src/lib/simbrief/parser";
import { generateProfile, parseSpeedSchedule } from "../src/lib/engine/profile";
import { resolveAircraft } from "../src/lib/aircraft/resolve";
import { buildSeedDatabase } from "../src/lib/aircraft/seed";
import type { AircraftDatabase } from "../src/lib/aircraft/types";
import { geofsJson, toGeofs, GeofsExportError } from "../src/lib/export/geofs";

let passed = 0;
const test = (name: string, fn: () => void) => {
  try { fn(); passed++; console.log("  ✓", name); }
  catch (e) { console.error("  ✗", name, "\n   ", (e as Error).message); process.exitCode = 1; }
};
const near = (a: number, b: number, tol: number, msg = "") => assert.ok(Math.abs(a - b) <= tol, `${msg} expected ${b} ±${tol}, got ${a}`);

console.log("Atmosphere (ICAO ISA reference points)");
test("sea level", () => { near(isaTemperatureK(0), 288.15, 1e-9); near(isaPressurePa(0), 101325, 1e-6); });
test("tropopause 36,089 ft ≈ 216.65 K / 22,632 Pa", () => { near(isaTemperatureK(36089.24), 216.65, 0.01); near(isaPressurePa(36089.24), 22632, 5); });
test("FL350 pressure ≈ 23,842 Pa", () => near(isaPressurePa(35000), 23842, 15));
test("CAS = TAS = Mach·a0 at sea level", () => near(casToMach(661.47867, 0), 1.0, 1e-3));
test("CAS↔Mach round trip", () => near(machToCas(casToMach(280, 33000), 33000), 280, 1e-6));
test("300 kt / M0.78 crossover ≈ FL290", () => near(crossoverAltitudeFt(300, 0.78)!, 29000, 400));
test("M0.78 at FL370 ISA ≈ 447 kt TAS", () => near(machToTas(0.78, 37000), 447, 2));

console.log("Speed-schedule parsing");
test("climb 250/300/78", () => { const s = parseSpeedSchedule("250/300/78", "climb", "climb_profile"); assert.equal(s.iasLow.value, 250); assert.equal(s.ias.value, 300); assert.equal(s.mach.value, 0.78); assert.equal(s.crossoverFt.status, "ESTIMATED"); });
test("descent 78/300/250 keeps low speed last", () => { const s = parseSpeedSchedule("78/300/250", "descent", "descent_profile"); assert.equal(s.iasLow.value, 250); assert.equal(s.ias.value, 300); });
test("named profile is UNAVAILABLE, not guessed", () => { const s = parseSpeedSchedule("CI 30", "climb", "climb_profile"); assert.equal(s.ias.status, "UNAVAILABLE"); assert.equal(s.mach.status, "UNAVAILABLE"); });

console.log("Parser");
const text = readFileSync("samples/synthetic-ofp.json", "utf8");
const plan = parseOfpText(text, { importMethod: "file" });
test("reads airports, aircraft, navlog", () => { assert.equal(plan.origin.icao, "XDEP"); assert.equal(plan.aircraft.icao, "A20N"); assert.ok(plan.navlog.length > 10); });
test("flags synthetic fixture", () => assert.ok(plan.synthetic && plan.issues[0].message.includes("SYNTHETIC")));
test("rejects non-JSON", () => assert.throws(() => parseOfpText("{nope", { importMethod: "file" }), OfpParseError));
test("rejects non-OFP JSON", () => assert.throws(() => parseOfp({ hello: 1 }, { importMethod: "file" }), /origin|destination/));
test("reports SimBrief error status", () => assert.throws(() => parseOfp({ fetch: { status: "Error: Unknown UserID" } }, { importMethod: "simbrief" }), /Unknown UserID/));
test("JSON with code is treated as data", () => { const p = parseOfp({ origin: { icao_code: "constructor" }, destination: { icao_code: "__proto__" } }, { importMethod: "file" }); assert.equal(p.navlog.length, 0); assert.ok(p.issues.some((i) => i.severity === "error")); });
test("empty XML elements ({}) become null", () => assert.equal(plan.origin.iata, null));

console.log("Engine — no aircraft data");
const db: AircraftDatabase = buildSeedDatabase();
const sel = { variantId: "a320neo", implementationId: "fbw-a32nx", simulator: "msfs2020" as const };
const ac = resolveAircraft(db, sel)!;
const prof = generateProfile(plan, ac, "MSFS 2020");
test("all nine phases present for a full plan", () => assert.deepEqual(prof.phases.map((p) => p.id), ["takeoff", "initial_climb", "climb", "cruise", "initial_descent", "descent", "approach", "final_approach", "landing"]));
test("phases are contiguous", () => { for (let i = 1; i < prof.phases.length; i++) near(prof.phases[i].startDist, prof.phases[i - 1].endDist, 1e-6); });
test("navlog IAS is VERIFIED and unchanged", () => { const p = prof.points.find((x) => x.ident === "TOC")!; assert.equal(p.ias.status, "VERIFIED"); assert.equal(p.ias.value, Number(plan.navlog.find((f) => f.ident === "TOC")!.iasKt)); });
test("vertical speeds are ESTIMATED with a method", () => { const p = prof.points[3]; assert.equal(p.vs.status, "ESTIMATED"); assert.ok(p.vs.method); });
test("V-speeds UNAVAILABLE without data", () => assert.equal(prof.phases[0].refs.find((r) => r.label.startsWith("V1"))!.rv.status, "UNAVAILABLE"));
test("configuration UNAVAILABLE without database values", () => assert.ok(prof.phases.find((p) => p.id === "approach")!.configuration.every((c) => c.rv.status === "UNAVAILABLE")));
test("limits all UNAVAILABLE in seed database", () => assert.ok(prof.limits.every((l) => l.rv.status === "UNAVAILABLE")));
test("step climb detected", () => assert.ok(prof.events.some((e) => e.title === "Step climb")));
test("climb crossover event estimated", () => assert.ok(prof.events.some((e) => e.title.startsWith("IAS → Mach") && e.rv?.status === "ESTIMATED")));
test("timeline in chronological order", () => { const t = prof.timeline.map((x) => x.elapsed.value as number).filter((x) => x !== null); assert.deepEqual(t, [...t].sort((a, b) => a - b)); });
test("warning about missing database values", () => assert.ok(prof.warnings.some((w) => w.includes("no verified performance values"))));

console.log("Engine — aircraft selection changes output (test-only values)");
const testDb: AircraftDatabase = JSON.parse(JSON.stringify(db));
const impl = testDb.implementations.find((i) => i.id === "fbw-a32nx")!;
const src = { title: "UNIT TEST FIXTURE — not aircraft data" };
impl.values.push(
  { id: "t1", key: "vmo", value: 290, unit: "kt IAS", source: src, status: "verified", lastChecked: "2026-01-01" },
  { id: "t2", key: "vfe", value: 111, unit: "kt IAS", configuration: "TEST CONF", source: src, status: "verified", lastChecked: "2026-01-01" },
  { id: "t3", key: "landing_config", value: "TEST landing configuration text", unit: "", source: src, status: "verified", lastChecked: "2026-01-01" },
  { id: "t4", key: "mmo", value: 0.5, unit: "Mach", source: src, status: "unverified" },
);
testDb.variants.find((v) => v.id === "a320neo")!.values.push({ id: "t5", key: "max_alt", value: 37000, unit: "ft", source: src, status: "verified", lastChecked: "2026-01-01" });
const ac2 = resolveAircraft(testDb, sel)!;
const prof2 = generateProfile(plan, ac2, "MSFS 2020");
test("verified VMO used and exceedance flagged", () => assert.ok(prof2.warnings.some((w) => w.includes("exceeds the verified VMO"))));
test("unverified MMO is NOT used", () => assert.ok(!prof2.warnings.some((w) => w.includes("MMO"))) );
test("pending count warning", () => assert.ok(prof2.warnings.some((w) => w.includes("unverified value(s)"))));
test("variant fallback warns about add-on", () => assert.ok(prof2.warnings.some((w) => w.includes("real-aircraft"))));
test("max altitude exceedance flagged", () => assert.ok(prof2.warnings.some((w) => w.includes("maximum operating altitude"))));
test("VFE appears as approach configuration event", () => assert.ok(prof2.phases.find((p) => p.id === "approach")!.events.some((e) => e.rv?.value === 111)));
test("landing config VERIFIED with source", () => { const c = prof2.phases.find((p) => p.id === "landing")!.configuration[0]; assert.equal(c.rv.status, "VERIFIED"); assert.equal(c.rv.source?.title, src.title); });
test("different add-on → values not shared", () => { const p3 = generateProfile(plan, resolveAircraft(testDb, { ...sel, implementationId: "asobo-a320neo" })!, "MSFS 2020"); assert.ok(!p3.warnings.some((w) => w.includes("VMO"))); });

console.log("Engine — incomplete data");
const raw = JSON.parse(text);
test("no times → VS/time UNAVAILABLE, profile still built", () => {
  const r = JSON.parse(text); r.navlog.fix.forEach((f: Record<string, unknown>) => { delete f.time_total; }); delete r.times;
  const p = generateProfile(parseOfp(r, { importMethod: "file" }), null, "—");
  assert.ok(p.phases.length >= 5); assert.ok(p.points.slice(1).every((x) => x.vs.status === "UNAVAILABLE"));
  assert.equal(p.timeline.find((t) => t.id === "off")!.clockUtc.status, "UNAVAILABLE");
});
test("no TOC/TOD idents → derived with warning", () => {
  const r = JSON.parse(text); r.navlog.fix.forEach((f: Record<string, string>) => { if (f.ident === "TOC" || f.ident === "TOD") f.ident = "XX"; });
  const p = generateProfile(parseOfp(r, { importMethod: "file" }), null, "—");
  assert.ok(p.warnings.some((w) => w.includes("Top of climb derived"))); assert.ok(p.phases.some((x) => x.id === "cruise"));
});
test("no IAS, Mach only → IAS ESTIMATED", () => {
  const r = JSON.parse(text); r.navlog.fix.forEach((f: Record<string, string>) => { f.ind_airspeed = "0"; });
  const p = generateProfile(parseOfp(r, { importMethod: "file" }), null, "—");
  assert.equal(p.points.find((x) => x.ident === "TOC")!.ias.status, "ESTIMATED");
});
test("missing elevations warned", () => { const r = JSON.parse(text); delete r.origin.elevation; const p = generateProfile(parseOfp(r, { importMethod: "file" }), null, "—"); assert.ok(p.warnings.some((w) => w.includes("Departure elevation missing"))); });
test("short low flight (no FL100) has no climb/approach phases", () => {
  const r = JSON.parse(text);
  r.navlog.fix = [{ ident: "A", altitude_feet: "4000", distance: "10", time_total: "300", stage: "CLB" }, { ident: "TOC", altitude_feet: "6000", distance: "8", time_total: "500", stage: "CLB" }, { ident: "TOD", altitude_feet: "6000", distance: "20", time_total: "900", stage: "CRZ" }, { ident: "XARR", altitude_feet: "1800", distance: "15", time_total: "1300", stage: "DSC" }];
  const p = generateProfile(parseOfp(r, { importMethod: "file" }), null, "—");
  const ids = p.phases.map((x) => x.id); assert.ok(!ids.includes("climb")); assert.ok(!ids.includes("approach")); assert.ok(ids.includes("cruise"));
});
test("single navlog fix object (not array) accepted", () => { const r = JSON.parse(text); r.navlog.fix = r.navlog.fix[5]; assert.equal(parseOfp(r, { importMethod: "file" }).navlog.length, 1); });
void raw;

console.log("GeoFS export (structure of a GeoFS file that loads: samples/geofs-reference-LFPG-OMDB.json)");
const ref = JSON.parse(readFileSync("samples/geofs-reference-LFPG-OMDB.json", "utf8")) as Record<string, unknown>[];
const keySig = (p: Record<string, unknown>) => Object.keys(p).join(",");
const refKeySets = new Set(ref.map(keySig));
const refTypes = new Set(ref.map((p) => p.type));
const withCoords = JSON.parse(text);
withCoords.origin.pos_lat = "49.02325"; withCoords.origin.pos_long = "2.56212";
withCoords.destination.pos_lat = "25.23592"; withCoords.destination.pos_long = "55.39488";
withCoords.navlog.fix.forEach((f: Record<string, string>, i: number) => { f.pos_lat = String(48 - i * 0.5 + 0.123456); f.pos_long = String(3 + i * 0.7); if (i === 3) f.type = "vor"; });
const gplan = parseOfp(withCoords, { importMethod: "file" });
const g = toGeofs(gplan);
const out = JSON.parse(geofsJson(g)) as Record<string, unknown>[];
test("top level is an array, one line", () => { assert.ok(Array.isArray(out)); assert.ok(!geofsJson(g).includes("\n")); });
// "spd" is the per-waypoint speed GeoFS's flightPlan.import reads (see src/lib/export/geofs.ts)
test("same key sets as the reference (+ spd)", () => out.forEach((p) => assert.ok(refKeySets.has(keySig(p)) || refKeySets.has(keySig(p).replace(",spd", "")), keySig(p))));
test("airports carry no invented speed", () => { assert.equal(out[0].spd, undefined); assert.equal(out.at(-1)!.spd, undefined); });
test("every navlog waypoint gets a speed", () => { assert.equal(g.speedCount, out.length - 2); out.slice(1, -1).forEach((p) => assert.ok(p.spd !== undefined, String(p.ident))); });
test("knots below crossover = navlog IAS", () => { const f = gplan.navlog.find((x) => x.stage === "CLB" && (x.altitudeFt ?? 0) < 20000)!; assert.equal(out.find((p) => p.ident === f.ident)!.spd, f.iasKt); });
test("Mach string in cruise (GeoFS 'M' format)", () => { const p = out.find((x) => x.ident === "T_O_C")!; assert.match(String(p.spd), /^M0\.\d{2}$/); });
test("Mach above climb crossover (FL293 for 300 kt / M.78)", () => { const f = gplan.navlog.find((x) => x.stage === "CLB" && (x.altitudeFt ?? 0) > 30000 && x.ident !== "TOC"); if (f) assert.match(String(out.find((p) => p.ident === f.ident)!.spd), /^M/); });
test("descent below crossover back to knots", () => { const f = gplan.navlog.filter((x) => x.stage === "DSC" && (x.altitudeFt ?? 99999) < 20000 && x.iasKt !== null).at(0)!; assert.equal(typeof out.find((p) => p.ident === f.ident)!.spd, "number"); });
test("every spd parses like GeoFS's selectWaypoint does", () => out.filter((p) => p.spd !== undefined).forEach((p) => {
  // GeoFS: parseInt(spd) in knots, or if String(spd) starts with "M": Mach = parseFloat(spd.substr(1))
  const mach = String(p.spd).toUpperCase().startsWith("M");
  if (mach) { assert.equal(typeof p.spd, "string"); const m = parseFloat((p.spd as string).substr(1)); assert.ok(m > 0.3 && m < 1, `${p.ident} ${p.spd}`); }
  else { const k = parseInt(String(p.spd)); assert.ok(k >= 100 && k <= 400, `${p.ident} ${p.spd}`); }
}));
test("only point types used by the reference", () => out.forEach((p) => assert.ok(refTypes.has(p.type), String(p.type))));
test("DPT first and DST last, at alt 0 with heading", () => { assert.equal(out[0].type, "DPT"); assert.equal(out[0].ident, "XDEP"); assert.equal(out[0].alt, 0); assert.equal(out.at(-1)!.type, "DST"); assert.equal(out.at(-1)!.ident, "XARR"); assert.equal(typeof out.at(-1)!.heading, "number"); });
test("destination airport not duplicated as a waypoint", () => assert.equal(out.filter((p) => p.ident === "XARR").length, 1));
test("TOC/TOD written as T_O_C/T_O_D of type FIX", () => { assert.equal(out.find((p) => p.ident === "T_O_C")?.type, "FIX"); assert.equal(out.find((p) => p.ident === "T_O_D")?.type, "FIX"); });
test("VOR kept as VOR", () => assert.ok(out.some((p) => p.type === "VOR")));
test("coordinates rounded to 5 decimals, altitudes integer feet", () => out.forEach((p) => { assert.ok((String(p.lat).split(".")[1]?.length ?? 0) <= 5); assert.ok((String(p.lon).split(".")[1]?.length ?? 0) <= 5); assert.ok(Number.isInteger(p.alt)); }));
test("altitudes taken unchanged from the navlog", () => assert.equal(out.find((p) => p.ident === "T_O_C")?.alt, gplan.navlog.find((f) => f.ident === "TOC")!.altitudeFt));
test("runway heading estimated from designator, with warning", () => { assert.equal(out[0].heading, 90); assert.ok(g.warnings.some((w) => w.includes("09L"))); });
test("runway true course from SimBrief TLR preferred", () => {
  const r = JSON.parse(JSON.stringify(withCoords)); r.tlr = { takeoff: { runway: [{ identifier: "09L", true_course: "86.6" }] } };
  assert.equal(toGeofs(parseOfp(r, { importMethod: "file" })).points[0].heading, 87);
});
test("file named DEP-ARR.json like the reference", () => assert.equal(g.fileName, "XDEP-XARR.json"));
test("missing airport coordinates → clear error", () => assert.throws(() => toGeofs(plan), GeofsExportError));

console.log(`\n${passed} tests passed${process.exitCode ? " — FAILURES above" : ""}`);
