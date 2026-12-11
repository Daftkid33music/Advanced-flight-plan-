"use client";
import { ConfirmForm } from "@/components/ConfirmForm";
import { FlightSummary, IssuesList } from "@/components/FlightSummary";
import { ImportPanel } from "@/components/ImportPanel";
import { GeofsExportButton } from "@/components/GeofsExport";
import { Stepper } from "@/components/Shell";
import { Card, Notice, PageHeader } from "@/components/ui";
import { useApp } from "@/lib/state/store";

export default function ImportPage() {
  const { plan, ready } = useApp();
  const counts = plan ? { e: plan.issues.filter((i) => i.severity === "error").length, w: plan.issues.filter((i) => i.severity === "warning").length } : null;
  return (
    <>
      <Stepper current={plan ? 2 : 1} />
      <PageHeader kicker="Step 1" title="Import flight plan">Load a SimBrief OFP. FLIGHT PROFILE reads every field it can find, and lists anything missing or inconsistent instead of filling the gap.</PageHeader>
      <ImportPanel />
      {ready && plan && (
        <div className="mt-8 space-y-6">
          <Notice tone={counts!.e ? "error" : counts!.w ? "warn" : "ok"} title={counts!.e ? "Imported with errors" : "Flight plan imported"}>
            {plan.origin.icao ?? "?"} → {plan.destination.icao ?? "?"}, {plan.navlog.length} navlog fixes. {counts!.e} error(s), {counts!.w} warning(s).
          </Notice>
          <FlightSummary plan={plan} />
          <div className="panel flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <div>
              <div className="font-semibold">Fly it in GeoFS</div>
              <p className="text-xs text-muted">Download this route as a GeoFS flight plan (waypoints, altitudes, runway headings). No aircraft selection needed.</p>
            </div>
            <GeofsExportButton plan={plan} variant="primary" />
          </div>
          <Card kicker="Import validation" title="Validation report"><IssuesList issues={plan.issues} /></Card>
          <ConfirmForm plan={plan} />
        </div>
      )}
    </>
  );
}
