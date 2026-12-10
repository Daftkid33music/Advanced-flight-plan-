"use client";
import { PERF_KEYS, type AircraftDatabase, type PerfValue } from "@/lib/aircraft/types";
import { ReliabilityBadge } from "./ui";

export function ValuesTable({ values, db, actions }: { values: PerfValue[]; db: AircraftDatabase; actions?: (v: PerfValue) => React.ReactNode }) {
  if (!values.length) return <p className="rounded-md border border-dashed hairline p-4 text-sm text-muted">No performance values recorded. Nothing is shown in profiles for this record until sourced values are added.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead><tr className="border-b-2 border-navy-900 text-left">
          {["Quantity", "Value", "Configuration / conditions", "Source", "Status", ""].map((h) => <th key={h} className="label-caps px-2 py-2">{h}</th>)}
        </tr></thead>
        <tbody>
          {values.map((v) => {
            const doc = v.source.documentId ? db.documents.find((d) => d.id === v.source.documentId) : null;
            return (
              <tr key={v.id} className="border-b hairline align-top">
                <td className="px-2 py-2">{PERF_KEYS[v.key]?.label ?? v.key}</td>
                <td className="px-2 py-2 font-mono tabular">{String(v.value)} <span className="text-muted">{v.unit}</span></td>
                <td className="px-2 py-2 text-xs">{[v.configuration, v.conditions].filter(Boolean).join(" · ") || "—"}{v.notes && <div className="text-muted">{v.notes}</div>}</td>
                <td className="px-2 py-2 text-xs">
                  <div className="font-medium">{v.source.title}</div>
                  {v.source.reference && <div className="text-muted">{v.source.reference}</div>}
                  {v.source.url && <a className="text-navy-600 underline" href={v.source.url} target="_blank" rel="noreferrer noopener">link</a>}
                  {doc && <a className="ml-2 text-navy-600 underline" href={`/api/aircraft/docs/${doc.id}`}>{doc.title}</a>}
                </td>
                <td className="px-2 py-2 text-xs">
                  {v.status === "verified" ? <ReliabilityBadge status="VERIFIED" /> : <span className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[0.6rem] font-semibold tracking-wider text-amber-800">UNVERIFIED · NOT USED</span>}
                  {v.lastChecked && <div className="mt-1 text-muted">checked {v.lastChecked}{v.checkedBy && ` by ${v.checkedBy}`}</div>}
                </td>
                <td className="px-2 py-2 text-right">{actions?.(v)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function staleOrPending(v: PerfValue, days = 365) {
  if (v.status !== "verified") return "unverified";
  if (!v.lastChecked) return "no check date";
  const age = (Date.now() - new Date(v.lastChecked).getTime()) / 86400000;
  return age > days ? `checked ${Math.floor(age)} days ago` : null;
}
