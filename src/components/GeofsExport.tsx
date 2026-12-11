"use client";
import { useEffect, useState } from "react";
import { download } from "@/lib/export/exporters";
import { geofsJson, GeofsExportError, toGeofs } from "@/lib/export/geofs";
import type { FlightPlan } from "@/lib/simbrief/types";
import { Button, Notice } from "./ui";

/** Downloads the plan in GeoFS's flight-plan JSON format and reports what was approximated. */
export function GeofsExportButton({ plan, variant = "secondary" }: { plan: FlightPlan; variant?: "primary" | "secondary" }) {
  const [result, setResult] = useState<{ tone: "ok" | "warn" | "error"; text: string; warnings: string[] } | null>(null);
  useEffect(() => {
    if (!result || result.tone === "error") return;
    const t = setTimeout(() => setResult(null), 12000);
    return () => clearTimeout(t);
  }, [result]);
  const run = () => {
    try {
      const r = toGeofs(plan);
      download(r.fileName, geofsJson(r), "application/json");
      setResult({ tone: r.warnings.length ? "warn" : "ok", text: `${r.fileName} downloaded: ${r.points.length} points, ${r.speedCount} with an automatic speed (knots below the crossover altitude, Mach above). In GeoFS, import it from the flight plan menu: the autopilot takes each waypoint's altitude and speed when it becomes active.`, warnings: r.warnings });
    } catch (e) {
      setResult({ tone: "error", text: e instanceof GeofsExportError ? e.message : `GeoFS export failed: ${(e as Error).message}`, warnings: [] });
    }
  };
  return (
    <span className="relative inline-flex">
      <Button variant={variant} onClick={run} title="Flight plan file for GeoFS (waypoint array)">GeoFS</Button>
      {result && (
        <div className="absolute right-0 top-full z-30 mt-2 w-[min(26rem,calc(100vw-2rem))] text-left shadow-xl no-print" role="status">
          <Notice tone={result.tone} title={result.tone === "error" ? "GeoFS export failed" : "GeoFS flight plan"}>
            <p>{result.text}</p>
            {result.warnings.length > 0 && <ul className="mt-1 list-disc pl-4 text-xs">{result.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>}
            <button className="mt-2 text-xs underline" onClick={() => setResult(null)}>Close</button>
          </Notice>
        </div>
      )}
    </span>
  );
}
