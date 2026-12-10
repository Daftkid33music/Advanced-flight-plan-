"use client";
import type { GeneratedProfile } from "@/lib/engine/profile";
import { PHASE_META } from "@/lib/engine/profile";
import { printSection } from "@/lib/export/print";
import { fmtAlt, fmtDist, fmtRv } from "@/lib/format";
import { num } from "@/lib/reliability";
import { useApp } from "@/lib/state/store";
import { Value } from "./Inspector";
import { Button, Card } from "./ui";

export function Timeline({ profile }: { profile: GeneratedProfile }) {
  const { settings } = useApp();
  const items = profile.timeline;
  const known = items.map((i) => num(i.elapsed)).filter((v): v is number => v !== null);
  const t0 = Math.min(0, ...known), t1 = Math.max(1, ...known);
  const pct = (t: number) => ((t - t0) / (t1 - t0)) * 100;
  const phaseBars = profile.phases.filter((p) => p.startTime !== null && p.endTime !== null);
  return (
    <Card id="timeline" kicker="Expected progression" title="Flight timeline" className="print-section" actions={<Button size="sm" onClick={() => printSection("timeline")}>Print timeline</Button>}>
      <div data-section="timeline" />
      {known.length < 2 ? <p className="text-sm text-muted">The OFP has no usable timing information. Events are listed in sequence below without times.</p> : (
        <div className="mb-8 mt-2">
          <div className="relative h-4 overflow-hidden rounded-full bg-surface">
            {phaseBars.map((p) => (
              <div key={p.id} title={`${p.name}`} className="absolute top-0 h-full" style={{ left: `${pct(p.startTime!)}%`, width: `${Math.max(0.3, pct(p.endTime!) - pct(p.startTime!))}%`, background: p.color }} />
            ))}
          </div>
          <div className="relative mt-1 h-10">
            {items.filter((i) => num(i.elapsed) !== null && ["out", "off", "toc", "tod", "on", "in"].includes(i.id)).map((i) => (
              <div key={i.id} className="absolute -translate-x-1/2 text-center" style={{ left: `${pct(num(i.elapsed)!)}%` }}>
                <div className="mx-auto h-2 w-px bg-navy-900" />
                <div className="whitespace-nowrap text-[0.65rem] font-semibold">{i.id.toUpperCase()}</div>
                <div className="whitespace-nowrap text-[0.65rem] text-muted tabular">{fmtRv(i.clockUtc, settings)}</div>
              </div>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-3 text-[0.68rem] text-muted">
            {profile.phases.map((p) => <span key={p.id} className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm" style={{ background: p.color }} />{p.name}</span>)}
          </div>
        </div>
      )}
      <ol className="relative border-l-2 border-line pl-6">
        {items.map((i) => (
          <li key={i.id} className="relative pb-4 last:pb-0">
            <span className="absolute -left-[31px] top-1 h-3 w-3 rounded-full border-2 border-white" style={{ background: i.phaseId ? PHASE_META[i.phaseId].color : "#0b1f3a" }} />
            <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
              <div className="font-semibold">{i.label}</div>
              <div className="flex gap-5 text-xs tabular">
                <span><span className="label-caps mr-1">Clock</span><Value label={`${i.label} — clock time`} rv={i.clockUtc} /></span>
                <span><span className="label-caps mr-1">Elapsed</span><Value label={`${i.label} — elapsed since take-off`} rv={i.elapsed} /></span>
              </div>
            </div>
            <div className="text-xs text-muted tabular">{i.distNm !== null && fmtDist(i.distNm, settings)}{i.altFt !== null && ` · ${fmtAlt(Math.round(i.altFt), settings)}`}</div>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-[0.7rem] text-muted">Times shown in {settings.timeZone === "utc" ? "UTC" : "local time"}. Phase-boundary times between navlog fixes are interpolated (ESTIMATED). FLIGHT PROFILE does not invent times when the OFP has none.</p>
    </Card>
  );
}
