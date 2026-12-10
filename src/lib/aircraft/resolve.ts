/** Pure helpers shared by client and server. */
import type { AircraftDatabase, AircraftSelection, Implementation, PerfKey, PerfValue, Variant } from "./types";

export interface ResolvedValue {
  value: PerfValue;
  level: "implementation" | "variant";
}

export interface ResolvedAircraft {
  variant: Variant;
  manufacturerName: string;
  implementation: Implementation | null;
  simulatorId: string;
  /** Verified values usable by the engine, keyed by PerfKey (multiple for VFE etc.). */
  values: Map<PerfKey, ResolvedValue[]>;
  /** Unverified values that exist but are NOT used. */
  pendingCount: number;
  warnings: string[];
  label: string;
}

export function findVariantByIcao(db: AircraftDatabase, icao: string | null): Variant[] {
  if (!icao) return [];
  const c = icao.trim().toUpperCase();
  return db.variants.filter((v) => v.icaoType === c);
}

export function resolveAircraft(db: AircraftDatabase, sel: AircraftSelection): ResolvedAircraft | null {
  const variant = db.variants.find((v) => v.id === sel.variantId);
  if (!variant) return null;
  const implementation = sel.implementationId ? db.implementations.find((i) => i.id === sel.implementationId) ?? null : null;
  const manufacturerName = db.manufacturers.find((m) => m.id === variant.manufacturerId)?.name ?? variant.manufacturerId;
  const warnings: string[] = [];
  const values = new Map<PerfKey, ResolvedValue[]>();
  let pendingCount = 0;

  const implVals = implementation?.values ?? [];
  for (const v of implVals) {
    if (v.status !== "verified") { pendingCount++; continue; }
    const arr = values.get(v.key) ?? [];
    arr.push({ value: v, level: "implementation" });
    values.set(v.key, arr);
  }
  const fallbackKeys = new Set<string>();
  for (const v of variant.values) {
    if (v.status !== "verified") { pendingCount++; continue; }
    if (values.has(v.key) && values.get(v.key)!.some((r) => r.level === "implementation")) continue;
    const arr = values.get(v.key) ?? [];
    arr.push({ value: v, level: "variant" });
    values.set(v.key, arr);
    fallbackKeys.add(v.key);
  }

  if (implementation && !implementation.simulators.includes(sel.simulator as never))
    warnings.push(`${implementation.product} is not listed for the selected simulator. Check the add-on selection.`);
  if (!implementation)
    warnings.push("No add-on selected: only real-aircraft reference values (if any) are used. Simulator add-ons can differ from the real aircraft.");
  else if (fallbackKeys.size > 0)
    warnings.push(
      `${fallbackKeys.size} reference value type(s) come from the real-aircraft ${variant.name} record, not from ${implementation.product}. The add-on may behave differently.`,
    );
  if (values.size === 0)
    warnings.push(`The database has no verified performance values for this ${implementation ? "add-on or " : ""}variant yet. The profile is built from SimBrief data and standard-atmosphere calculations only.`);
  if (pendingCount > 0) warnings.push(`${pendingCount} unverified value(s) exist for this aircraft and are NOT used until verified.`);

  const label = `${manufacturerName} ${variant.name}${implementation ? ` · ${implementation.product}` : ""}`;
  return { variant, manufacturerName, implementation, simulatorId: sel.simulator, values, pendingCount, warnings, label };
}

export function countValues(db: AircraftDatabase) {
  let verified = 0, unverified = 0;
  for (const x of [...db.variants, ...db.implementations]) for (const v of x.values) v.status === "verified" ? verified++ : unverified++;
  return { verified, unverified };
}
