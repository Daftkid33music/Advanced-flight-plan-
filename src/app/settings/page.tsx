"use client";
import { useState } from "react";
import { Button, Card, Field, inputCls, Notice, PageHeader } from "@/components/ui";
import { SIMULATORS, type SimulatorId } from "@/lib/aircraft/types";
import { DEFAULT_SETTINGS } from "@/lib/state/settings";
import { useApp } from "@/lib/state/store";

export default function SettingsPage() {
  const { settings: s, updateSettings: set, db, recent, clearRecent } = useApp();
  const [saved, setSaved] = useState(false);
  const flash = () => { setSaved(true); setTimeout(() => setSaved(false), 1500); };
  const u = (p: Parameters<typeof set>[0]) => { set(p); flash(); };
  const defVariant = db?.variants.find((v) => v.id === s.defaultVariantId);
  const defImpl = db?.implementations.find((i) => i.id === s.defaultImplementationId);
  return (
    <>
      <PageHeader kicker="Preferences" title="Settings" actions={saved ? <span className="text-sm text-verified">Saved ✓</span> : undefined}>Stored in this browser only. FLIGHT PROFILE needs no account.</PageHeader>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Preferred units">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Altitude"><select className={inputCls} value={s.altitudeUnit} onChange={(e) => u({ altitudeUnit: e.target.value as "ft" | "m" })}><option value="ft">Feet (ft) / flight levels</option><option value="m">Metres (m)</option></select></Field>
            <Field label="Speed"><select className={inputCls} value={s.speedUnit} onChange={(e) => u({ speedUnit: e.target.value as "kt" | "kmh" })}><option value="kt">Knots (kt)</option><option value="kmh">km/h</option></select></Field>
            <Field label="Vertical speed"><select className={inputCls} value={s.vsUnit} onChange={(e) => u({ vsUnit: e.target.value as "fpm" | "ms" })}><option value="fpm">Feet per minute</option><option value="ms">Metres per second</option></select></Field>
            <Field label="Distance"><select className={inputCls} value={s.distanceUnit} onChange={(e) => u({ distanceUnit: e.target.value as "nm" | "km" })}><option value="nm">Nautical miles</option><option value="km">Kilometres</option></select></Field>
            <Field label="Times"><select className={inputCls} value={s.timeZone} onChange={(e) => u({ timeZone: e.target.value as "utc" | "local" })}><option value="utc">UTC (Zulu)</option><option value="local">Browser local time</option></select></Field>
          </div>
          <p className="mt-3 text-xs text-muted">Mach numbers are dimensionless and are never converted. Weights stay in the units of the OFP.</p>
        </Card>
        <Card title="Simulator & default aircraft">
          <div className="space-y-4">
            <Field label="Preferred simulator"><select className={inputCls} value={s.preferredSimulator} onChange={(e) => u({ preferredSimulator: e.target.value as SimulatorId })}>{SIMULATORS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
            <div className="text-sm">
              <div className="label-caps mb-1">Default aircraft</div>
              {defVariant ? <>{defVariant.name}{defImpl ? ` · ${defImpl.product}` : " · add-on not specified"} <Button size="sm" variant="ghost" onClick={() => u({ defaultVariantId: null, defaultImplementationId: null })}>Clear</Button></> : <span className="text-muted">None. Set one on the Aircraft page.</span>}
            </div>
          </div>
        </Card>
        <Card title="SimBrief connection">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="SimBrief username"><input className={inputCls} value={s.simbriefUsername} onChange={(e) => set({ simbriefUsername: e.target.value })} onBlur={flash} /></Field>
            <Field label="SimBrief user / pilot ID"><input className={inputCls} value={s.simbriefUserId} onChange={(e) => set({ simbriefUserId: e.target.value.replace(/\D/g, "") })} onBlur={flash} inputMode="numeric" /></Field>
          </div>
          <p className="mt-3 text-xs text-muted">FLIGHT PROFILE fetches your latest OFP through its server from SimBrief&apos;s public fetch endpoint. No password or API key is stored or needed.</p>
        </Card>
        <Card title="Export preferences">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="PDF paper size"><select className={inputCls} value={s.pdfPaper} onChange={(e) => u({ pdfPaper: e.target.value as "a4" | "letter" })}><option value="a4">A4 landscape</option><option value="letter">US Letter landscape</option></select></Field>
            <Field label="CSV separator"><select className={inputCls} value={s.csvSeparator} onChange={(e) => u({ csvSeparator: e.target.value as "," | ";" })}><option value=",">Comma (,)</option><option value=";">Semicolon (;) — European Excel</option></select></Field>
          </div>
          <label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" checked={s.pdfIncludePoints} onChange={(e) => u({ pdfIncludePoints: e.target.checked })} /> Include the navlog point table in the PDF</label>
        </Card>
        <Card title="Stored data">
          <p className="text-sm text-muted">{recent.length} recent flight plan(s) saved on this device.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="danger" onClick={() => { clearRecent(); flash(); }} disabled={!recent.length}>Clear recent plans</Button>
            <Button onClick={() => { set(DEFAULT_SETTINGS); flash(); }}>Reset settings</Button>
          </div>
        </Card>
        <Notice tone="warn" title="Simulation use only">FLIGHT PROFILE is a flight simulation reference tool. Do not use it for real-world flight planning, navigation or aircraft operation.</Notice>
      </div>
    </>
  );
}
