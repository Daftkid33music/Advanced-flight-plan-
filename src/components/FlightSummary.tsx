"use client";
import { fmtClock, fmtDuration } from "@/lib/format";
import type { FlightPlan, ParseIssue } from "@/lib/simbrief/types";
import { useApp } from "@/lib/state/store";
import { Card, cx, Stat } from "./ui";

const nn = (v: number | null, unit = "") => (v === null ? "—" : `${v.toLocaleString("en-US")}${unit ? " " + unit : ""}`);

export function IssuesList({ issues }: { issues: ParseIssue[] }) {
  if (!issues.length) return <p className="text-sm text-verified">All expected fields were found.</p>;
  const order = { error: 0, warning: 1, info: 2 };
  return (
    <ul className="divide-y hairline text-sm">
      {[...issues].sort((a, b) => order[a.severity] - order[b.severity]).map((i, k) => (
        <li key={k} className="flex gap-3 py-2">
          <span className={cx("mt-0.5 h-5 shrink-0 rounded px-1.5 text-[0.6rem] font-bold uppercase leading-5 tracking-wider", i.severity === "error" ? "bg-red-100 text-red-700" : i.severity === "warning" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600")}>{i.severity}</span>
          <span className="flex-1">{i.message}</span>
          <code className="hidden shrink-0 text-[0.7rem] text-muted md:block">{i.field}</code>
        </li>
      ))}
    </ul>
  );
}

export function FlightSummary({ plan }: { plan: FlightPlan }) {
  const { settings } = useApp();
  const w = plan.units ?? "";
  const t = plan.times;
  return (
    <Card kicker="Imported from SimBrief — original values preserved" title={`${plan.airline ?? ""}${plan.flightNumber ?? ""} ${plan.origin.icao ?? "????"} → ${plan.destination.icao ?? "????"}`.trim()}>
      <div className="grid grid-cols-2 gap-x-6 gap-y-5 md:grid-cols-4 xl:grid-cols-6">
        <Stat label="Departure" value={plan.origin.icao ?? "—"} sub={[plan.origin.name, plan.origin.runway && `RWY ${plan.origin.runway}`].filter(Boolean).join(" · ") || "—"} />
        <Stat label="Arrival" value={plan.destination.icao ?? "—"} sub={[plan.destination.name, plan.destination.runway && `RWY ${plan.destination.runway}`].filter(Boolean).join(" · ") || "—"} />
        <Stat label="Alternate" value={plan.alternate?.icao ?? "—"} sub={plan.alternate?.name ?? undefined} />
        <Stat label="Aircraft" value={plan.aircraft.icao ?? "—"} sub={[plan.aircraft.name, plan.aircraft.registration].filter(Boolean).join(" · ") || undefined} />
        <Stat label="Initial altitude" value={plan.initialAltitudeFt !== null ? `FL${Math.round(plan.initialAltitudeFt / 100)}` : "—"} sub={plan.stepClimbString ?? undefined} />
        <Stat label="Distance" value={nn(plan.routeDistanceNm, "NM")} sub={plan.airDistanceNm !== null ? `Air ${nn(plan.airDistanceNm, "NM")}` : undefined} />
        <Stat label="Trip time" value={t.estTimeEnrouteSec !== null ? fmtDuration(t.estTimeEnrouteSec) : "—"} sub={t.estBlockSec !== null ? `Block ${fmtDuration(t.estBlockSec)}` : undefined} />
        <Stat label="Off / On" value={t.schedOff !== null ? fmtClock(t.schedOff, settings) : "—"} sub={t.schedOn !== null ? `On ${fmtClock(t.schedOn, settings)}` : undefined} />
        <Stat label="Cost index" value={plan.costIndex ?? "—"} sub={plan.cruiseProfile ?? undefined} />
        <Stat label="Climb / descent" value={plan.climbProfile ?? "—"} sub={plan.descentProfile ? `Desc ${plan.descentProfile}` : undefined} />
        <Stat label="Avg wind / ISA" value={plan.avgWindComponentKt !== null ? `${plan.avgWindComponentKt > 0 ? "+" : ""}${plan.avgWindComponentKt} kt` : "—"} sub={plan.avgIsaDevC !== null ? `ISA ${plan.avgIsaDevC >= 0 ? "+" : ""}${plan.avgIsaDevC} °C` : undefined} />
        <Stat label="Navlog" value={`${plan.navlog.length} fixes`} sub={plan.importMethod === "simbrief" ? "Fetched from SimBrief" : plan.fileName ?? plan.importMethod} />
      </div>
      <div className="mt-6 grid gap-6 border-t hairline pt-5 md:grid-cols-2">
        <div>
          <div className="label-caps mb-2">Weights ({w || "units unknown"})</div>
          <table className="w-full text-sm tabular"><tbody>
            {[["Payload", plan.weights.payload], ["Est. ZFW", plan.weights.estZfw], ["Est. TOW", plan.weights.estTow], ["Est. LDW", plan.weights.estLdw], ["Max TOW", plan.weights.maxTow], ["Max LDW", plan.weights.maxLdw]].map(([k, v]) => (
              <tr key={k as string} className="border-b hairline last:border-0"><td className="py-1 text-muted">{k}</td><td className="py-1 text-right">{nn(v as number | null)}</td></tr>
            ))}
          </tbody></table>
        </div>
        <div>
          <div className="label-caps mb-2">Fuel ({w || "units unknown"})</div>
          <table className="w-full text-sm tabular"><tbody>
            {[["Ramp", plan.fuel.rampFuel], ["Take-off", plan.fuel.takeoffFuel], ["Trip burn", plan.fuel.tripBurn], ["Contingency", plan.fuel.contingency], ["Alternate", plan.fuel.alternateBurn], ["Reserve", plan.fuel.reserve], ["Landing", plan.fuel.landingFuel]].map(([k, v]) => (
              <tr key={k as string} className="border-b hairline last:border-0"><td className="py-1 text-muted">{k}</td><td className="py-1 text-right">{nn(v as number | null)}</td></tr>
            ))}
          </tbody></table>
        </div>
      </div>
      {plan.route && (
        <div className="mt-5 border-t hairline pt-4">
          <div className="label-caps mb-1">Route</div>
          <p className="break-words font-mono text-xs leading-relaxed text-navy-800">{plan.route}</p>
        </div>
      )}
      {(plan.origin.metar || plan.destination.metar) && (
        <div className="mt-4 grid gap-3 border-t hairline pt-4 md:grid-cols-2">
          {plan.origin.metar && <div><div className="label-caps mb-1">Departure METAR</div><p className="font-mono text-xs">{plan.origin.metar}</p></div>}
          {plan.destination.metar && <div><div className="label-caps mb-1">Arrival METAR</div><p className="font-mono text-xs">{plan.destination.metar}</p></div>}
        </div>
      )}
      {plan.corrections.length > 0 && (
        <div className="mt-4 border-t hairline pt-4">
          <div className="label-caps mb-1">Manual corrections</div>
          <ul className="text-xs">{plan.corrections.map((c, i) => <li key={i}><code>{c.field}</code>: {c.original ?? "(empty)"} → <strong>{c.corrected}</strong> <span className="text-muted">({c.at.slice(0, 16).replace("T", " ")}Z)</span></li>)}</ul>
        </div>
      )}
    </Card>
  );
}
