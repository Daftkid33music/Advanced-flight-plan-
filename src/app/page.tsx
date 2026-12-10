"use client";
import { useRouter } from "next/navigation";
import { ImportPanel } from "@/components/ImportPanel";
import { Button, Card, LinkButton } from "@/components/ui";
import { countValues } from "@/lib/aircraft/resolve";
import { useApp } from "@/lib/state/store";

const FEATURES = [
  { t: "Genuine SimBrief import", d: "Upload an OFP JSON file or fetch your latest plan by username. Every field is validated, and missing data is reported, never invented." },
  { t: "Aircraft-specific database", d: "Manufacturer → exact variant → simulator → add-on. A default 747-8 and a PMDG 747-8 are separate profiles and never share data silently." },
  { t: "Traceable values", d: "Every number is VERIFIED, ESTIMATED or UNAVAILABLE. Click any value to see its source, method, conditions and limitations." },
  { t: "Interactive profile graph", d: "Colour-coded climb, cruise and descent phases with annotations, zoom, hover read-outs and per-phase details." },
  { t: "Progression table & timeline", d: "A chronological breakdown with IAS, Mach, TAS, GS and vertical speed, kept distinct, plus milestones with times." },
  { t: "PDF, CSV, JSON & print", d: "Export a formatted reference document containing the profile, tables, sources and limitations." },
];

function HeroIllustration() {
  // Decorative illustration only (not flight data).
  const phases = ["#1F3A93", "#2E6FD8", "#0E9AA7", "#2BA84A", "#7B4FD6", "#B5389C", "#D9478A", "#A61E22"];
  const xs = [0, 30, 80, 150, 330, 380, 440, 480, 500];
  const ys = [120, 100, 70, 22, 22, 45, 82, 108, 120];
  return (
    <svg viewBox="0 0 500 130" className="w-full" role="img" aria-label="Decorative climb, cruise and descent illustration">
      {phases.map((c, i) => (
        <path key={i} d={`M${xs[i]},${ys[i]} L${xs[i + 1]},${ys[i + 1]} L${xs[i + 1]},124 L${xs[i]},124 Z`} fill={c} opacity={0.14} />
      ))}
      {phases.map((c, i) => (
        <line key={i} x1={xs[i]} y1={ys[i]} x2={xs[i + 1]} y2={ys[i + 1]} stroke={c} strokeWidth={3} strokeLinecap="round" />
      ))}
      <line x1="0" y1="124" x2="500" y2="124" stroke="#cfd6e0" />
    </svg>
  );
}

export default function Home() {
  const router = useRouter();
  const { recent, setPlan, removeRecent, ready, db, plan } = useApp();
  const counts = db ? countValues(db) : null;
  return (
    <div className="space-y-10">
      <section className="grid items-center gap-10 lg:grid-cols-[1.1fr_1fr]">
        <div>
          <div className="label-caps text-navy-600">SimBrief flight plan analyzer</div>
          <h1 className="mt-2 text-4xl font-semibold leading-tight tracking-tight text-navy-900 md:text-5xl">
            From a SimBrief OFP to a <span className="text-navy-600">traceable</span> flight profile.
          </h1>
          <p className="mt-4 max-w-xl text-[0.95rem] text-muted">
            FLIGHT PROFILE analyses your plan, matches it to the exact aircraft, simulator and add-on you fly, and builds the climb, cruise and
            descent profile with altitudes, IAS, Mach, TAS and vertical speeds. Every value shows where it comes from.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <LinkButton href="/import" variant="primary">Import flight plan</LinkButton>
            {plan && <LinkButton href="/profile">Open current profile</LinkButton>}
            <LinkButton href="/database">Browse aircraft database</LinkButton>
          </div>
          <p className="mt-5 text-xs text-muted">For flight simulation only. Not for real-world flight planning or operations.</p>
        </div>
        <div className="panel p-6">
          <HeroIllustration />
          <div className="mt-4 grid grid-cols-3 gap-3 border-t hairline pt-4 text-center">
            <div><div className="text-xl font-semibold tabular">{db ? db.variants.length : "—"}</div><div className="label-caps">Variants</div></div>
            <div><div className="text-xl font-semibold tabular">{db ? db.implementations.length : "—"}</div><div className="label-caps">Add-on profiles</div></div>
            <div><div className="text-xl font-semibold tabular">{counts ? counts.verified : "—"}</div><div className="label-caps">Verified values</div></div>
          </div>
          {counts && counts.verified === 0 && (
            <p className="mt-3 text-[0.7rem] text-muted">The database has no verified performance values yet. Profiles use SimBrief data and standard-atmosphere calculations until an administrator adds sourced values.</p>
          )}
        </div>
      </section>

      <Card kicker="Get started" title="Import a flight plan">
        <ImportPanel compact />
      </Card>

      {ready && recent.length > 0 && (
        <Card kicker="Saved on this device" title="Recent flight plans">
          <ul className="divide-y hairline">
            {recent.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <div className="font-mono text-sm font-semibold">{r.label}</div>
                  <div className="text-xs text-muted">
                    {r.plan.aircraft.icao ?? "?"} · {r.plan.navlog.length} fixes · imported {new Date(r.importedAt).toLocaleString()}
                    {r.plan.synthetic && " · synthetic demo"}
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => { setPlan(r.plan); router.push("/import#confirm"); }}>Load</Button>
                  <Button size="sm" variant="ghost" onClick={() => removeRecent(r.id)}>Remove</Button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <section>
        <div className="label-caps mb-3">Main features</div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {FEATURES.map((f, i) => (
            <div key={f.t} className="panel p-5">
              <div className="font-mono text-xs text-navy-500">{String(i + 1).padStart(2, "0")}</div>
              <h3 className="mt-1 font-semibold">{f.t}</h3>
              <p className="mt-1.5 text-sm text-muted">{f.d}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
