"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { hasBlockingErrors } from "@/lib/simbrief/parser";
import type { FlightPlan } from "@/lib/simbrief/types";
import { useApp } from "@/lib/state/store";
import { Button, Card, Field, inputCls, Notice } from "./ui";

type Def = { key: string; label: string; get: (p: FlightPlan) => string | number | null; set: (p: FlightPlan, v: string) => void; numeric?: boolean; pattern?: RegExp; hint?: string };
const DEFS: Def[] = [
  { key: "origin.icao_code", label: "Departure (ICAO)", get: (p) => p.origin.icao, set: (p, v) => { p.origin.icao = v.toUpperCase(); }, pattern: /^[A-Za-z0-9]{3,4}$/ },
  { key: "origin.plan_rwy", label: "Departure runway", get: (p) => p.origin.runway, set: (p, v) => { p.origin.runway = v.toUpperCase(); }, pattern: /^[0-3]?\d[LRCW]?$/i },
  { key: "origin.elevation", label: "Departure elevation (ft)", get: (p) => p.origin.elevationFt, set: (p, v) => { p.origin.elevationFt = Number(v); }, numeric: true },
  { key: "destination.icao_code", label: "Arrival (ICAO)", get: (p) => p.destination.icao, set: (p, v) => { p.destination.icao = v.toUpperCase(); }, pattern: /^[A-Za-z0-9]{3,4}$/ },
  { key: "destination.plan_rwy", label: "Arrival runway", get: (p) => p.destination.runway, set: (p, v) => { p.destination.runway = v.toUpperCase(); }, pattern: /^[0-3]?\d[LRCW]?$/i },
  { key: "destination.elevation", label: "Arrival elevation (ft)", get: (p) => p.destination.elevationFt, set: (p, v) => { p.destination.elevationFt = Number(v); }, numeric: true },
  { key: "aircraft.icaocode", label: "Aircraft type (ICAO)", get: (p) => p.aircraft.icao, set: (p, v) => { p.aircraft.icao = v.toUpperCase(); }, pattern: /^[A-Za-z0-9]{2,4}$/ },
  { key: "general.initial_altitude", label: "Initial cruise altitude (ft)", get: (p) => p.initialAltitudeFt, set: (p, v) => { p.initialAltitudeFt = Number(v); }, numeric: true, hint: "Changes the reported cruise altitude only. The navlog altitudes used for the graph are not modified." },
  { key: "weights.est_ldw", label: "Est. landing weight", get: (p) => p.weights.estLdw, set: (p, v) => { p.weights.estLdw = Number(v); }, numeric: true },
];

export function ConfirmForm({ plan }: { plan: FlightPlan }) {
  const router = useRouter();
  const { setPlan, setConfirmed, confirmed } = useApp();
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(DEFS.map((d) => [d.key, d.get(plan)?.toString() ?? ""])));
  const [errs, setErrs] = useState<Record<string, string>>({});
  const blocking = hasBlockingErrors(plan);

  function submit() {
    const e: Record<string, string> = {};
    const next: FlightPlan = JSON.parse(JSON.stringify(plan));
    for (const d of DEFS) {
      const orig = d.get(plan)?.toString() ?? "";
      const v = vals[d.key].trim();
      if (v === orig) continue;
      if (v === "") { e[d.key] = "Cannot be cleared (leave original value)."; continue; }
      if (d.numeric && !Number.isFinite(Number(v))) { e[d.key] = "Must be a number."; continue; }
      if (d.pattern && !d.pattern.test(v)) { e[d.key] = "Invalid format."; continue; }
      d.set(next, v);
      next.corrections.push({ field: d.key, original: orig || null, corrected: v, at: new Date().toISOString() });
      // a corrected field resolves its "missing" issue
      next.issues = next.issues.filter((i) => i.field !== d.key);
    }
    setErrs(e);
    if (Object.keys(e).length) return;
    if (next.corrections.length !== plan.corrections.length) setPlan(next);
    if (hasBlockingErrors(next)) return;
    setConfirmed(true);
    router.push("/aircraft");
  }

  return (
    <Card id="confirm" kicker="Step 2" title="Confirm flight information" actions={confirmed ? <span className="text-xs font-medium text-verified">✓ Confirmed</span> : undefined}>
      <p className="mb-4 text-sm text-muted">Check the values below. Edit a field only if the OFP is wrong. Every change is recorded next to the original value, and the original value is kept.</p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {DEFS.map((d) => {
          const orig = d.get(plan)?.toString() ?? "";
          const changed = vals[d.key].trim() !== orig;
          return (
            <Field key={d.key} label={d.label} hint={errs[d.key] ? <span className="text-red-700">{errs[d.key]}</span> : changed ? <span className="text-estimated">Original: {orig || "(empty)"}</span> : d.hint ?? (orig ? "From OFP" : "Missing in OFP")}>
              <input className={inputCls + (changed ? " border-amber-400" : "")} value={vals[d.key]} onChange={(e) => setVals((v) => ({ ...v, [d.key]: e.target.value }))} inputMode={d.numeric ? "decimal" : undefined} />
            </Field>
          );
        })}
      </div>
      <div className="mt-4 text-sm text-muted">
        <strong className="text-navy-900">Flight conditions from the OFP:</strong>{" "}
        {plan.avgIsaDevC !== null ? `average ISA deviation ${plan.avgIsaDevC >= 0 ? "+" : ""}${plan.avgIsaDevC} °C` : "ISA deviation not provided"}
        {", "}
        {plan.avgWindComponentKt !== null ? `average wind component ${plan.avgWindComponentKt > 0 ? "+" : ""}${plan.avgWindComponentKt} kt` : "wind component not provided"}.
      </div>
      {blocking && <div className="mt-4"><Notice tone="error" title="Cannot continue">The plan is missing required information (see the validation report). Correct the departure/arrival fields above, or import a complete OFP.</Notice></div>}
      <div className="mt-5 flex justify-end">
        <Button variant="primary" onClick={submit} disabled={blocking && plan.navlog.length === 0}>Confirm and select aircraft →</Button>
      </div>
    </Card>
  );
}
