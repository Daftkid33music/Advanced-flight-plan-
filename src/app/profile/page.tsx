"use client";
import { useEffect, useMemo, useState } from "react";
import { Value } from "@/components/Inspector";
import { annotationRefs, ProfileChart } from "@/components/ProfileChart";
import { ProgressionTable } from "@/components/ProgressionTable";
import { Stepper } from "@/components/Shell";
import { Timeline } from "@/components/Timeline";
import { GeofsExportButton } from "@/components/GeofsExport";
import { Button, Card, cx, LinkButton, Notice, PageHeader, ReliabilityBadge, Spinner } from "@/components/ui";
import { resolveAircraft } from "@/lib/aircraft/resolve";
import { SIMULATORS } from "@/lib/aircraft/types";
import { generateProfile, PHASE_META, type FlightEvent, type GeneratedProfile, type PhaseId } from "@/lib/engine/profile";
import { download, fileStem, toCsv, toJson, toPdf } from "@/lib/export/exporters";
import { fmtAlt, fmtDist, fmtDuration } from "@/lib/format";
import { RELIABILITY_DESCRIPTIONS, type Reliability } from "@/lib/reliability";
import { useApp } from "@/lib/state/store";

function useIsCompact() {
  const [c, setC] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const f = () => setC(mq.matches);
    f(); mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, []);
  return c;
}

const KIND_LABEL: Record<FlightEvent["kind"], string> = { milestone: "Milestone", transition: "Transition", configuration: "Configuration", restriction: "Restriction", limit: "Limit", warning: "Warning" };

export default function ProfilePage() {
  const { plan, db, selection, settings, ready } = useApp();
  const [selected, setSelected] = useState<PhaseId | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [exportErr, setExportErr] = useState<string | null>(null);
  const compact = useIsCompact();

  const resolved = useMemo(() => (db && selection ? resolveAircraft(db, selection) : null), [db, selection]);
  const simName = SIMULATORS.find((s) => s.id === selection?.simulator)?.name ?? "Simulator not specified";
  const profile: GeneratedProfile | null = useMemo(() => {
    if (!plan || plan.navlog.length === 0 || !db || !selection) return null;
    return generateProfile(plan, resolved, simName);
  }, [plan, db, selection, resolved, simName]);

  if (!ready || (plan && selection && !db)) return <div className="flex items-center gap-2 text-sm text-muted"><Spinner /> Loading…</div>;
  if (!plan) return <Empty title="No flight plan loaded" body="Import a SimBrief flight plan to generate a profile." href="/import" cta="Import flight plan" />;
  if (plan.navlog.length === 0) return <Empty title="This plan has no navigation log" body="A profile needs SimBrief navlog fixes with altitudes. Import a complete OFP." href="/import" cta="Import another plan" />;
  if (!selection) return <Empty title="No aircraft selected" body="Choose the exact aircraft, simulator and add-on first." href="/aircraft" cta="Select aircraft" />;
  if (!profile) return null;

  const phase = profile.phases.find((p) => p.id === selected) ?? null;

  async function exportAs(kind: "pdf" | "csv" | "json") {
    if (!profile || !plan) return;
    setBusy(kind); setExportErr(null);
    try {
      if (kind === "csv") download(`${fileStem(plan)}.csv`, toCsv(profile, settings), "text/csv;charset=utf-8");
      if (kind === "json") download(`${fileStem(plan)}.json`, toJson(profile, plan), "application/json");
      if (kind === "pdf") {
        const svg = document.getElementById("export-chart") as SVGSVGElement | null;
        download(`${fileStem(plan)}.pdf`, await toPdf(profile, plan, settings, svg), "application/pdf");
      }
    } catch (e) { setExportErr(`Export failed: ${(e as Error).message}`); }
    finally { setBusy(null); }
  }

  const title = `${plan.airline ?? ""}${plan.flightNumber ?? ""} ${plan.origin.icao ?? "????"} → ${plan.destination.icao ?? "????"}`.trim();
  const crz = profile.phases.find((p) => p.id === "cruise");

  return (
    <div className="space-y-6">
      <div className="no-print"><Stepper current={4} /></div>
      <PageHeader
        kicker="Flight profile"
        title={title}
        actions={
          <>
            <Button variant="primary" onClick={() => exportAs("pdf")} disabled={!!busy}>{busy === "pdf" ? <Spinner /> : "↓"} PDF</Button>
            <Button onClick={() => exportAs("csv")} disabled={!!busy}>CSV</Button>
            <Button onClick={() => exportAs("json")} disabled={!!busy} title="FLIGHT PROFILE report data (not a simulator flight plan)">JSON</Button>
            <GeofsExportButton plan={plan} />
            <Button onClick={() => window.print()}>Print</Button>
          </>
        }
      >
        <span className="font-medium text-navy-900">{profile.aircraftLabel}</span> · {simName} · {fmtDist(profile.totalDistNm, settings)} · max {fmtAlt(profile.maxAltFt, settings)}
        {plan.times.estTimeEnrouteSec !== null && ` · ${fmtDuration(plan.times.estTimeEnrouteSec)} trip`}
      </PageHeader>
      <p className="hidden text-xs print:block">For flight simulation use only. Not for real-world flight planning or operations.</p>
      {exportErr && <Notice tone="error">{exportErr}</Notice>}

      {profile.warnings.length > 0 && (
        <details className="panel group print-hide" open={profile.warnings.length <= 3}>
          <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-3 text-sm font-semibold">
            <span><span className="mr-2 inline-block rounded bg-amber-100 px-1.5 text-xs text-amber-800">{profile.warnings.length}</span>Data warnings and limitations</span>
            <span className="text-muted group-open:rotate-180">▾</span>
          </summary>
          <ul className="space-y-1.5 border-t hairline px-5 py-3 text-sm">{profile.warnings.map((w, i) => <li key={i} className="flex gap-2"><span className="text-estimated">▲</span>{w}</li>)}</ul>
        </details>
      )}

      {/* ---- graph ---- */}
      <Card kicker="Interactive" title="Graphical flight profile" className="print-hide"
        actions={<div className="hidden gap-3 text-[0.68rem] text-muted sm:flex">{(["VERIFIED", "ESTIMATED", "UNAVAILABLE"] as Reliability[]).map((s) => <span key={s} title={RELIABILITY_DESCRIPTIONS[s]}><ReliabilityBadge status={s} /></span>)}</div>}>
        <ProfileChart profile={profile} settings={settings} selected={selected} onSelect={setSelected} mode={compact ? "compact" : "full"} />
        {/* static copy for PDF export */}
        <div aria-hidden className="pointer-events-none fixed -left-[5000px] top-0 w-[1200px] print:hidden">
          <ProfileChart profile={profile} settings={settings} mode="static" svgId="export-chart" />
        </div>
        {compact && (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {profile.phases.map((p) => (
              <button key={p.id} onClick={() => setSelected(selected === p.id ? null : p.id)} className={cx("focus-ring rounded-lg border p-3 text-left", selected === p.id ? "border-navy-900" : "hairline")}>
                <div className="mb-1 flex items-center gap-2 text-xs font-bold uppercase tracking-wider" style={{ color: p.color }}><span className="h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} />{p.name}</div>
                {annotationRefs(p).map((r, i) => <div key={i} className="flex justify-between gap-2 text-xs"><span className="text-muted">{r.label}</span><Value label={r.label} rv={r.rv} /></div>)}
              </button>
            ))}
          </div>
        )}
        <div className="mt-4 flex flex-wrap gap-2 border-t hairline pt-4">
          {profile.phases.map((p) => (
            <button key={p.id} onClick={() => setSelected(selected === p.id ? null : p.id)} className={cx("focus-ring flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition", selected === p.id ? "text-white" : "hairline bg-white hover:border-navy-500")} style={selected === p.id ? { background: p.color, borderColor: p.color } : undefined}>
              <span className="h-2 w-2 rounded-full" style={{ background: selected === p.id ? "#fff" : p.color }} />{p.name}
            </button>
          ))}
        </div>
      </Card>

      {/* ---- selected phase ---- */}
      {phase && (
        <section className="panel fade-in overflow-hidden print-hide" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-white" style={{ background: phase.color }}>
            <div>
              <div className="text-[0.65rem] font-semibold uppercase tracking-[0.15em] opacity-80">Selected phase</div>
              <h2 className="text-lg font-semibold">{phase.name}</h2>
            </div>
            <div className="text-right text-xs tabular opacity-90">
              {fmtDist(phase.startDist, settings)} → {fmtDist(phase.endDist, settings)} · {fmtAlt(Math.round(phase.startAlt), settings)} → {fmtAlt(Math.round(phase.endAlt), settings)}
              {phase.startTime !== null && phase.endTime !== null && <> · {fmtDuration(phase.endTime - phase.startTime)}</>}
            </div>
          </div>
          <div className="grid gap-6 p-5 lg:grid-cols-3">
            <div>
              <div className="label-caps mb-2">Speed & altitude references</div>
              <RefList refs={phase.refs} context={phase.name} />
            </div>
            <div>
              <div className="label-caps mb-2">Configuration references</div>
              <RefList refs={phase.configuration} context={phase.name} />
              <p className="mt-2 text-[0.7rem] text-muted">Simulator reference information from the aircraft database only. Not operational commands.</p>
            </div>
            <div>
              <div className="label-caps mb-2">Events in this phase</div>
              {phase.events.length === 0 ? <p className="text-sm text-muted">No events.</p> : <EventList events={phase.events} />}
              <p className="mt-3 text-[0.7rem] text-muted"><strong>Phase boundary:</strong> {phase.rule}</p>
            </div>
          </div>
        </section>
      )}

      {/* ---- flight events ---- */}
      <Card kicker="Configuration & transitions" title="Flight events" id="events">
        <div className="grid gap-x-8 gap-y-6 md:grid-cols-2 xl:grid-cols-3">
          {profile.phases.map((p) => (
            <div key={p.id}>
              <div className="mb-2 flex items-center gap-2 border-b-2 pb-1 text-xs font-bold uppercase tracking-[0.12em]" style={{ borderColor: p.color, color: p.color }}>{p.name}</div>
              {p.events.length ? <EventList events={p.events} /> : <p className="text-xs text-muted">No events.</p>}
              {!p.configuration.some((c) => c.rv.status === "VERIFIED") && ["takeoff", "initial_climb", "approach", "final_approach", "landing"].includes(p.id) && (
                <p className="mt-1.5 text-[0.7rem] text-unavailable">Configuration reference: unavailable for this aircraft (no verified database entry).</p>
              )}
            </div>
          ))}
        </div>
      </Card>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card kicker="Aircraft information" title={profile.aircraftLabel}>
          <div className="mb-3 text-xs text-muted">{simName}{resolved?.implementation && ` · ${resolved.implementation.developer}`}{resolved?.variant.icaoType && ` · ICAO ${resolved.variant.icaoType}`}</div>
          <div className="label-caps mb-1.5">Operating limitations</div>
          <RefList refs={profile.limits} context="Aircraft limitation" />
          <div className="mt-3"><LinkButton href={`/database?variant=${resolved?.variant.id ?? ""}`}>View in aircraft database</LinkButton></div>
        </Card>
        <Card kicker="Speed references" title="Speed schedules & cruise">
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <div className="label-caps mb-1.5">Climb ({profile.climbSchedule.raw ?? "—"})</div>
              <RefList context="Climb schedule" refs={[{ label: "IAS below FL100", rv: profile.climbSchedule.iasLow }, { label: "IAS", rv: profile.climbSchedule.ias }, { label: "Mach", rv: profile.climbSchedule.mach }, { label: "Crossover altitude", rv: profile.climbSchedule.crossoverFt }]} />
            </div>
            <div>
              <div className="label-caps mb-1.5">Descent ({profile.descentSchedule.raw ?? "—"})</div>
              <RefList context="Descent schedule" refs={[{ label: "Mach", rv: profile.descentSchedule.mach }, { label: "IAS", rv: profile.descentSchedule.ias }, { label: "Crossover altitude", rv: profile.descentSchedule.crossoverFt }, { label: "IAS below FL100", rv: profile.descentSchedule.iasLow }]} />
            </div>
          </div>
          {crz && <div className="mt-5"><div className="label-caps mb-1.5">Cruise</div><RefList refs={profile.cruise} context="Cruise" /></div>}
        </Card>
      </div>

      <ProgressionTable profile={profile} onSelectPhase={(id) => { setSelected(id); window.scrollTo({ top: 0, behavior: "smooth" }); }} />
      <Timeline profile={profile} />

      <Card kicker="Traceability" title="Sources, methods & limitations" className="print-hide">
        <div className="grid gap-6 md:grid-cols-3">
          <div>
            <div className="label-caps mb-2">Sources used</div>
            <ul className="space-y-2 text-sm">{profile.sources.map((s, i) => <li key={i}><div className="font-medium">{s.title}</div><div className="text-xs text-muted">{s.reference}{s.lastChecked && ` · checked ${s.lastChecked}`}</div></li>)}</ul>
          </div>
          <div>
            <div className="label-caps mb-2">Calculation methods</div>
            <ul className="list-disc space-y-1.5 pl-4 text-sm">{profile.methods.map((m, i) => <li key={i}>{m}</li>)}</ul>
          </div>
          <div>
            <div className="label-caps mb-2">Reliability levels</div>
            <ul className="space-y-2 text-sm">{(Object.keys(RELIABILITY_DESCRIPTIONS) as Reliability[]).map((k) => <li key={k}><ReliabilityBadge status={k} /> <span className="text-muted">{RELIABILITY_DESCRIPTIONS[k]}</span></li>)}</ul>
          </div>
        </div>
        <p className="mt-6 border-t hairline pt-4 text-xs text-muted">Engine {profile.engineVersion} · generated {new Date(profile.generatedAt).toLocaleString()} · For flight simulation use only. Not for real-world flight planning or operations.</p>
      </Card>
    </div>
  );
}

function RefList({ refs, context }: { refs: { label: string; rv: import("@/lib/reliability").ReliableValue }[]; context: string }) {
  if (!refs.length) return <p className="text-sm text-muted">None.</p>;
  return (
    <ul>
      {refs.map((r, i) => (
        <li key={i} className="flex items-center justify-between gap-3 border-b hairline py-1.5 text-sm last:border-0">
          <span className="min-w-0 text-muted">{r.label}</span>
          <span className="flex min-w-0 items-center gap-2"><Value label={r.label} rv={r.rv} context={context} badge="none" className="font-medium" /><ReliabilityBadge status={r.rv.status} compact /></span>
        </li>
      ))}
    </ul>
  );
}

function EventList({ events }: { events: FlightEvent[] }) {
  const { settings } = useApp();
  return (
    <ul className="space-y-2">
      {events.map((e) => (
        <li key={e.id} className="text-sm">
          <div className="flex items-center gap-2">
            <span className={cx("rounded px-1.5 py-px text-[0.58rem] font-bold uppercase tracking-wider", e.kind === "warning" ? "bg-red-100 text-red-700" : e.aircraftSpecific ? "bg-navy-900 text-white" : "bg-navy-100 text-navy-800")}>{KIND_LABEL[e.kind]}</span>
            <span className="font-medium">{e.title}</span>
            {e.rv && <ReliabilityBadge status={e.rv.status} compact />}
          </div>
          <p className="mt-0.5 text-xs text-muted">{e.detail}</p>
          {(e.distNm !== null || e.timeSec !== null) && <p className="text-[0.68rem] text-muted tabular">{e.distNm !== null && fmtDist(e.distNm, settings)}{e.timeSec !== null && ` · +${fmtDuration(e.timeSec)}`}</p>}
          {e.rv && <Value label={e.title} rv={e.rv} className="text-xs" context={PHASE_META[e.phaseId].name} />}
        </li>
      ))}
    </ul>
  );
}

function Empty({ title, body, href, cta }: { title: string; body: string; href: string; cta: string }) {
  return (
    <div className="panel mx-auto max-w-lg p-10 text-center">
      <h1 className="text-xl font-semibold">{title}</h1>
      <p className="mt-2 text-sm text-muted">{body}</p>
      <div className="mt-5"><LinkButton href={href} variant="primary">{cta}</LinkButton></div>
    </div>
  );
}
