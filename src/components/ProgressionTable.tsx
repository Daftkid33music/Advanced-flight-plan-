"use client";
import { Fragment, useMemo, useState } from "react";
import type { GeneratedProfile, ProgressionRow } from "@/lib/engine/profile";
import { PHASE_META } from "@/lib/engine/profile";
import { printSection } from "@/lib/export/print";
import { fmtDist, fmtDuration, fmtRv } from "@/lib/format";
import { num } from "@/lib/reliability";
import { useApp } from "@/lib/state/store";
import { Value } from "./Inspector";
import { Button, Card, cx, inputCls, ReliabilityBadge } from "./ui";

type SortKey = "distNm" | "altitude" | "ias" | "mach" | "tas" | "vs" | "timeSec";
const COLS: { k: SortKey | null; label: string; cls?: string }[] = [
  { k: "distNm", label: "Phase / point" },
  { k: "altitude", label: "Altitude" },
  { k: "ias", label: "IAS" },
  { k: "mach", label: "Mach" },
  { k: "tas", label: "TAS" },
  { k: "vs", label: "Vertical speed" },
  { k: null, label: "Configuration", cls: "hidden lg:table-cell" },
  { k: null, label: "Events", cls: "hidden xl:table-cell" },
];

export function rowToText(r: ProgressionRow, s: Parameters<typeof fmtRv>[1]) {
  return [r.label, fmtRv(r.altitude, s), fmtRv(r.ias, s), fmtRv(r.mach, s), fmtRv(r.tas, s), fmtRv(r.vs, s), r.configuration, r.events.join(" | ")];
}

export function ProgressionTable({ profile, onSelectPhase }: { profile: GeneratedProfile; onSelectPhase?: (id: ProgressionRow["phaseId"]) => void }) {
  const { settings, updateSettings } = useApp();
  const [sort, setSort] = useState<{ k: SortKey; dir: 1 | -1 }>({ k: "distNm", dir: 1 });
  const [phase, setPhase] = useState<string>("all");
  const [q, setQ] = useState("");
  const [showMilestones, setShowMilestones] = useState(true);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [copied, setCopied] = useState<string | null>(null);

  const rows = useMemo(() => {
    const val = (r: ProgressionRow, k: SortKey) => (k === "distNm" ? r.distNm : k === "timeSec" ? r.timeSec : num(r[k]));
    return profile.rows
      .filter((r) => (phase === "all" || r.phaseId === phase) && (showMilestones || r.type === "phase"))
      .filter((r) => !q || [r.label, r.configuration, ...r.events].join(" ").toLowerCase().includes(q.toLowerCase()))
      .sort((a, b) => {
        const va = val(a, sort.k), vb = val(b, sort.k);
        if (va === null && vb === null) return a.distNm - b.distNm;
        if (va === null) return 1;
        if (vb === null) return -1;
        return (va - vb) * sort.dir || a.distNm - b.distNm;
      });
  }, [profile.rows, phase, q, showMilestones, sort]);

  const copy = async (text: string, id: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(id); setTimeout(() => setCopied(null), 1500); }
    catch { setCopied("error"); }
  };
  const tableText = () => [["Phase", "Altitude", "IAS", "Mach", "TAS", "Vertical speed", "Configuration", "Events"], ...rows.map((r) => rowToText(r, settings))].map((r) => r.join("\t")).join("\n");

  return (
    <Card
      id="progression"
      kicker="Chronological"
      title="Flight progression"
      className="print-section"
      actions={
        <>
          <Button size="sm" onClick={() => copy(tableText(), "table")}>{copied === "table" ? "Copied ✓" : "Copy table"}</Button>
          <Button size="sm" onClick={() => printSection("table")}>Print table</Button>
        </>
      }
    >
      <div data-section="table" />
      <div className="mb-4 flex flex-wrap items-end gap-3 no-print">
        <select aria-label="Filter by phase" className={inputCls + " !h-8 !w-auto text-xs"} value={phase} onChange={(e) => setPhase(e.target.value)}>
          <option value="all">All phases</option>
          {profile.phases.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <input aria-label="Search" className={inputCls + " !h-8 !w-48 text-xs"} placeholder="Search events, configuration…" value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="flex items-center gap-1.5 text-xs text-muted"><input type="checkbox" checked={showMilestones} onChange={(e) => setShowMilestones(e.target.checked)} /> Milestone rows</label>
        <div className="ml-auto flex flex-wrap items-center gap-2 text-xs">
          <span className="label-caps">Units</span>
          <UnitSel value={settings.altitudeUnit} opts={[["ft", "ft"], ["m", "m"]]} onChange={(v) => updateSettings({ altitudeUnit: v as "ft" | "m" })} />
          <UnitSel value={settings.speedUnit} opts={[["kt", "kt"], ["kmh", "km/h"]]} onChange={(v) => updateSettings({ speedUnit: v as "kt" | "kmh" })} />
          <UnitSel value={settings.vsUnit} opts={[["fpm", "fpm"], ["ms", "m/s"]]} onChange={(v) => updateSettings({ vsUnit: v as "fpm" | "ms" })} />
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b-2 border-navy-900 text-left">
              <th className="w-6" />
              {COLS.map((c) => (
                <th key={c.label} className={cx("label-caps px-2 py-2", c.cls)}>
                  {c.k ? (
                    <button className="focus-ring inline-flex items-center gap-1 rounded hover:text-navy-900" onClick={() => setSort((s) => ({ k: c.k!, dir: s.k === c.k ? (-s.dir as 1 | -1) : 1 }))}>
                      {c.label}{sort.k === c.k && <span aria-hidden>{sort.dir === 1 ? "▲" : "▼"}</span>}
                    </button>
                  ) : c.label}
                </th>
              ))}
              <th className="w-14 no-print" />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={10} className="py-6 text-center text-muted">No rows match the filter.</td></tr>}
            {rows.map((r) => {
              const isOpen = open.has(r.id);
              const color = PHASE_META[r.phaseId].color;
              return (
                <Fragment key={r.id}>
                  <tr className={cx("border-b hairline align-top", r.type === "milestone" ? "bg-surface/60" : "", isOpen && "bg-navy-50/60")}>
                    <td className="py-2.5 pl-1">
                      <button className="focus-ring h-6 w-6 rounded text-muted hover:bg-navy-100 no-print" aria-expanded={isOpen} aria-label="Expand row" onClick={() => setOpen((s) => { const n = new Set(s); if (n.has(r.id)) n.delete(r.id); else n.add(r.id); return n; })}>{isOpen ? "▾" : "▸"}</button>
                    </td>
                    <td className="px-2 py-2.5">
                      <button className="focus-ring flex items-center gap-2 rounded text-left" onClick={() => onSelectPhase?.(r.phaseId)}>
                        <span className={cx("shrink-0", r.type === "phase" ? "h-3 w-3 rounded-sm" : "h-2 w-2 rotate-45")} style={{ background: color }} />
                        <span className={r.type === "phase" ? "font-semibold" : "text-navy-800"}>{r.label}</span>
                      </button>
                      <div className="ml-5 text-[0.7rem] text-muted tabular">{fmtDist(r.distNm, settings)}{r.timeSec !== null && ` · +${fmtDuration(r.timeSec)}`}</div>
                    </td>
                    <td className="px-2 py-2.5"><Value label={`${r.label} — altitude`} rv={r.altitude} /></td>
                    <td className="px-2 py-2.5"><Value label={`${r.label} — IAS`} rv={r.ias} /></td>
                    <td className="px-2 py-2.5"><Value label={`${r.label} — Mach`} rv={r.mach} /></td>
                    <td className="px-2 py-2.5"><Value label={`${r.label} — TAS`} rv={r.tas} /></td>
                    <td className="px-2 py-2.5"><Value label={`${r.label} — vertical speed`} rv={r.vs} /></td>
                    <td className={cx("max-w-[220px] px-2 py-2.5 text-xs", COLS[6].cls, r.configurationStatus === "UNAVAILABLE" && "text-unavailable")}>{r.configuration}</td>
                    <td className={cx("max-w-[260px] px-2 py-2.5 text-xs", COLS[7].cls)}>{r.events.length ? r.events.join(" · ") : <span className="text-unavailable">—</span>}</td>
                    <td className="px-1 py-2.5 text-right no-print">
                      <button className="focus-ring rounded px-1.5 py-0.5 text-[0.7rem] text-navy-600 hover:bg-navy-50" onClick={() => copy(rowToText(r, settings).join("\t"), r.id)}>{copied === r.id ? "✓" : "Copy"}</button>
                    </td>
                  </tr>
                  {isOpen && (
                    <tr className="border-b hairline bg-navy-50/40">
                      <td />
                      <td colSpan={9} className="px-2 pb-4 pt-1">
                        <div className="grid gap-x-8 gap-y-1.5 sm:grid-cols-2 xl:grid-cols-3">
                          {r.details.map((d, i) => (
                            <div key={i} className="flex items-center justify-between gap-3 border-b hairline py-1 text-xs">
                              <span className="text-muted">{d.label}</span>
                              <span className="flex items-center gap-1.5"><Value label={d.label} rv={d.rv} badge="none" /><ReliabilityBadge status={d.rv.status} compact /></span>
                            </div>
                          ))}
                          <div className="py-1 text-xs lg:hidden"><span className="text-muted">Configuration: </span>{r.configuration}</div>
                          <div className="py-1 text-xs xl:hidden"><span className="text-muted">Events: </span>{r.events.join(" · ") || "—"}</div>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {copied === "error" && <p className="mt-2 text-xs text-red-700">Clipboard access was blocked by the browser.</p>}
      <p className="mt-3 text-[0.7rem] text-muted">Phase rows show ranges over the navlog fixes inside the phase. <em>Italic</em> = ESTIMATED; grey “—” = UNAVAILABLE. Click any value for its source.</p>
    </Card>
  );
}

function UnitSel({ value, opts, onChange }: { value: string; opts: [string, string][]; onChange: (v: string) => void }) {
  return (
    <div className="inline-flex overflow-hidden rounded-md border border-line-strong">
      {opts.map(([v, l]) => (
        <button key={v} onClick={() => onChange(v)} className={cx("px-2 py-1 text-[0.7rem] font-medium", value === v ? "bg-navy-900 text-white" : "bg-white hover:bg-navy-50")}>{l}</button>
      ))}
    </div>
  );
}
