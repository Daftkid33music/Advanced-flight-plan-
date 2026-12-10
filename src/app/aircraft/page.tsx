"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Stepper } from "@/components/Shell";
import { Button, Card, cx, Field, inputCls, LinkButton, Notice, PageHeader, ReliabilityBadge } from "@/components/ui";
import { findVariantByIcao, resolveAircraft } from "@/lib/aircraft/resolve";
import { PERF_KEYS, SIMULATORS, type SimulatorId } from "@/lib/aircraft/types";
import { useApp } from "@/lib/state/store";

export default function AircraftPage() {
  const router = useRouter();
  const { db, dbError, plan, selection, setSelection, settings, updateSettings, ready, confirmed } = useApp();
  const [mfr, setMfr] = useState("");
  const [family, setFamily] = useState("");
  const [variantId, setVariantId] = useState("");
  const [sim, setSim] = useState<SimulatorId>(settings.preferredSimulator);
  const [implId, setImplId] = useState<string>("__none");
  const [initDone, setInitDone] = useState(false);

  const suggestions = useMemo(() => (db && plan ? findVariantByIcao(db, plan.aircraft.icao) : []), [db, plan]);

  // initialise from previous selection → OFP ICAO type → saved default
  useEffect(() => {
    if (!db || !ready || initDone) return;
    const v =
      db.variants.find((x) => x.id === selection?.variantId) ??
      suggestions[0] ??
      db.variants.find((x) => x.id === settings.defaultVariantId);
    if (v) {
      setMfr(v.manufacturerId); setFamily(v.family); setVariantId(v.id);
      if (selection?.variantId === v.id) { setSim(selection.simulator); setImplId(selection.implementationId ?? "__none"); }
      else if (settings.defaultVariantId === v.id && settings.defaultImplementationId) setImplId(settings.defaultImplementationId);
    }
    setInitDone(true);
  }, [db, ready, initDone, selection, suggestions, settings]);

  if (dbError) return <Notice tone="error">{dbError}</Notice>;
  if (!db) return <p className="text-sm text-muted">Loading aircraft database…</p>;

  const families = [...new Set(db.variants.filter((v) => v.manufacturerId === mfr).map((v) => v.family))];
  const variants = db.variants.filter((v) => v.manufacturerId === mfr && v.family === family);
  const impls = db.implementations.filter((i) => i.variantId === variantId);
  const implsForSim = impls.filter((i) => i.simulators.includes(sim));
  const sel = variantId ? { variantId, implementationId: implId === "__none" ? null : implId, simulator: sim } : null;
  const resolved = sel ? resolveAircraft(db, sel) : null;
  const variant = db.variants.find((v) => v.id === variantId);
  const icaoMismatch = variant && plan?.aircraft.icao && variant.icaoType && variant.icaoType !== plan.aircraft.icao.toUpperCase();

  const choose = (k: "mfr" | "family" | "variant", v: string) => {
    if (k === "mfr") { setMfr(v); setFamily(""); setVariantId(""); setImplId("__none"); }
    if (k === "family") { setFamily(v); setVariantId(""); setImplId("__none"); }
    if (k === "variant") { setVariantId(v); setImplId("__none"); }
  };

  return (
    <>
      <Stepper current={3} />
      <PageHeader kicker="Step 3" title="Aircraft selection">
        Select the exact aircraft, simulator and add-on you will fly. Performance references are looked up for that combination only.
      </PageHeader>
      {!plan && <div className="mb-6"><Notice tone="warn" title="No flight plan loaded">You can browse aircraft now, but a profile needs an imported plan. <a className="underline" href="/import">Import a flight plan</a>.</Notice></div>}
      {plan && !confirmed && <div className="mb-6"><Notice tone="info">The flight information has not been confirmed yet. <a className="underline" href="/import#confirm">Review it</a> before generating the profile.</Notice></div>}

      {suggestions.length > 0 && plan && (
        <div className="mb-6 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted">OFP aircraft type <strong className="font-mono text-navy-900">{plan.aircraft.icao}</strong> matches:</span>
          {suggestions.map((v) => (
            <button key={v.id} onClick={() => { setMfr(v.manufacturerId); setFamily(v.family); setVariantId(v.id); setImplId("__none"); }} className={cx("focus-ring rounded-full border px-3 py-1 text-xs font-medium", v.id === variantId ? "border-navy-900 bg-navy-900 text-white" : "hairline bg-white hover:border-navy-500")}>
              {db.manufacturers.find((m) => m.id === v.manufacturerId)?.name} {v.name}
            </button>
          ))}
        </div>
      )}
      {plan && plan.aircraft.icao && suggestions.length === 0 && (
        <div className="mb-6"><Notice tone="warn">The OFP aircraft type <strong>{plan.aircraft.icao}</strong> is not in the aircraft database yet. Choose the closest variant manually only if it really is the same aircraft, or continue without aircraft-specific data.</Notice></div>
      )}

      <div className="grid gap-6 xl:grid-cols-[1fr_420px]">
        <Card title="Aircraft">
          <div className="grid gap-5 md:grid-cols-3">
            <Picker label="1 · Manufacturer" value={mfr} onChange={(v) => choose("mfr", v)} options={db.manufacturers.map((m) => ({ v: m.id, l: m.name, n: db.variants.filter((x) => x.manufacturerId === m.id).length }))} />
            <Picker label="2 · Model / family" value={family} onChange={(v) => choose("family", v)} options={families.map((f) => ({ v: f, l: f }))} empty="Choose a manufacturer" />
            <Picker label="3 · Exact variant" value={variantId} onChange={(v) => choose("variant", v)} options={variants.map((v) => ({ v: v.id, l: v.name, sub: v.icaoType ?? undefined }))} empty="Choose a model" />
          </div>
          <div className="mt-6 grid gap-5 border-t hairline pt-5 md:grid-cols-2">
            <Field label="4 · Simulator">
              <select className={inputCls} value={sim} onChange={(e) => { setSim(e.target.value as SimulatorId); setImplId("__none"); }}>
                {SIMULATORS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
            <Field label="5 · Add-on / developer" hint={variantId && implsForSim.length === 0 ? "No add-on for this variant and simulator is in the database yet." : undefined}>
              <select className={inputCls} value={implId} onChange={(e) => setImplId(e.target.value)} disabled={!variantId}>
                <option value="__none">Not listed / not specified</option>
                {implsForSim.map((i) => <option key={i.id} value={i.id}>{i.product} — {i.developer}</option>)}
                {impls.filter((i) => !implsForSim.includes(i)).length > 0 && (
                  <optgroup label="Other simulators">
                    {impls.filter((i) => !implsForSim.includes(i)).map((i) => <option key={i.id} value={i.id}>{i.product} ({i.simulators.join(", ")})</option>)}
                  </optgroup>
                )}
              </select>
            </Field>
          </div>
          {icaoMismatch && <div className="mt-4"><Notice tone="warn">Selected variant ({variant!.icaoType}) differs from the OFP aircraft type ({plan!.aircraft.icao}). SimBrief planned this flight with different performance data.</Notice></div>}
        </Card>

        <Card kicker="Database lookup" title={resolved ? resolved.label : "No aircraft selected"}>
          {!resolved ? <p className="text-sm text-muted">Select a variant to see which performance references are available.</p> : (
            <>
              <div className="mb-3 text-xs text-muted">{SIMULATORS.find((s) => s.id === sim)?.name} · {resolved.variant.category}{resolved.variant.icaoType && ` · ICAO ${resolved.variant.icaoType}`}</div>
              <ul className="space-y-1.5">
                {(Object.keys(PERF_KEYS) as (keyof typeof PERF_KEYS)[]).map((k) => {
                  const rs = resolved.values.get(k);
                  return (
                    <li key={k} className="flex items-center justify-between gap-2 border-b hairline pb-1.5 text-xs last:border-0">
                      <span className={rs ? "" : "text-muted"}>{PERF_KEYS[k].label}</span>
                      {rs ? <span className="flex items-center gap-1.5"><span className="font-mono">{rs.length > 1 ? `${rs.length} values` : `${rs[0].value.value} ${rs[0].value.unit}`}</span><ReliabilityBadge status="VERIFIED" compact />{rs.some((r) => r.level === "variant") && resolved.implementation && <span title="Real-aircraft reference" className="text-estimated">ⓡ</span>}</span> : <ReliabilityBadge status="UNAVAILABLE" compact />}
                    </li>
                  );
                })}
              </ul>
              {resolved.warnings.length > 0 && <div className="mt-4 space-y-2">{resolved.warnings.map((w, i) => <Notice key={i} tone="warn">{w}</Notice>)}</div>}
            </>
          )}
        </Card>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" checked={!!variantId && settings.defaultVariantId === variantId && (settings.defaultImplementationId ?? "__none") === implId} onChange={(e) => updateSettings(e.target.checked ? { defaultVariantId: variantId, defaultImplementationId: implId === "__none" ? null : implId, preferredSimulator: sim } : { defaultVariantId: null, defaultImplementationId: null })} disabled={!variantId} />
          Use as my default aircraft
        </label>
        <div className="flex gap-2">
          <LinkButton href="/import#confirm">← Back</LinkButton>
          <Button variant="primary" disabled={!sel || !plan} onClick={() => { setSelection(sel); router.push("/profile"); }}>Generate flight profile →</Button>
        </div>
      </div>
    </>
  );
}

function Picker({ label, value, onChange, options, empty }: { label: string; value: string; onChange: (v: string) => void; options: { v: string; l: string; sub?: string; n?: number }[]; empty?: string }) {
  return (
    <div>
      <div className="label-caps mb-1.5">{label}</div>
      {options.length === 0 ? <p className="rounded-md border border-dashed hairline p-3 text-xs text-muted">{empty}</p> : (
        <div className="max-h-72 space-y-1 overflow-y-auto pr-1" role="listbox" aria-label={label}>
          {options.map((o) => (
            <button key={o.v} role="option" aria-selected={o.v === value} onClick={() => onChange(o.v)} className={cx("focus-ring flex w-full items-center justify-between rounded-md border px-3 py-2 text-left text-sm transition", o.v === value ? "border-navy-900 bg-navy-900 text-white" : "hairline bg-white hover:border-navy-500")}>
              <span>{o.l}</span>
              {(o.sub || o.n !== undefined) && <span className={cx("font-mono text-[0.7rem]", o.v === value ? "text-white/70" : "text-muted")}>{o.sub ?? o.n}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
