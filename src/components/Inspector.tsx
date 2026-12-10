"use client";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { fmtRv } from "@/lib/format";
import { RELIABILITY_DESCRIPTIONS, type ReliableValue } from "@/lib/reliability";
import { useApp } from "@/lib/state/store";
import { cx, ReliabilityBadge } from "./ui";

type Item = { label: string; rv: ReliableValue; context?: string };
const Ctx = createContext<(i: Item) => void>(() => {});
export const useInspect = () => useContext(Ctx);

/** Side drawer showing the provenance of any value the user clicks. */
export function InspectorProvider({ children }: { children: ReactNode }) {
  const [item, setItem] = useState<Item | null>(null);
  const { settings } = useApp();
  const open = useCallback((i: Item) => setItem(i), []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && setItem(null);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  const rv = item?.rv;
  return (
    <Ctx.Provider value={open}>
      {children}
      {item && rv && (
        <div className="fixed inset-0 z-50 no-print" onClick={() => setItem(null)}>
          <div className="absolute inset-0 bg-navy-950/20" />
          <aside
            role="dialog"
            aria-label="Value source"
            onClick={(e) => e.stopPropagation()}
            className="fade-in absolute right-0 top-0 h-full w-full max-w-md overflow-y-auto border-l hairline bg-white p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="label-caps">{item.context ?? "Value source"}</div>
                <h3 className="mt-1 text-lg font-semibold">{item.label}</h3>
              </div>
              <button className="focus-ring rounded px-2 py-1 text-muted hover:bg-navy-50" onClick={() => setItem(null)} aria-label="Close">✕</button>
            </div>
            <div className="mt-4 flex items-center gap-3">
              <span className="text-2xl font-semibold tabular">{fmtRv(rv, settings)}</span>
              <ReliabilityBadge status={rv.status} />
            </div>
            <p className="mt-2 text-xs text-muted">{RELIABILITY_DESCRIPTIONS[rv.status]}</p>
            <dl className="mt-5 space-y-4 text-sm">
              <Row k="Origin">{rv.status === "ESTIMATED" ? "Calculated" : rv.status === "VERIFIED" ? "Directly sourced" : "Not available"}</Row>
              {rv.source && (
                <Row k="Source">
                  <div className="font-medium">{rv.source.title}</div>
                  {rv.source.reference && <div className="font-mono text-xs text-muted break-all">{rv.source.reference}</div>}
                  {rv.source.url && <a className="text-xs text-navy-600 underline break-all" href={rv.source.url} target="_blank" rel="noreferrer noopener">{rv.source.url}</a>}
                  {rv.source.lastChecked && <div className="text-xs text-muted">Last checked {rv.source.lastChecked}</div>}
                </Row>
              )}
              {rv.method && <Row k="Method">{rv.method}</Row>}
              {rv.inputs && rv.inputs.length > 0 && (
                <Row k="Inputs"><ul className="list-disc pl-4">{rv.inputs.map((x, i) => <li key={i}>{x}</li>)}</ul></Row>
              )}
              {rv.appliesTo && <Row k="Aircraft">{rv.appliesTo}</Row>}
              {rv.conditions && <Row k="Conditions">{rv.conditions}</Row>}
              {rv.limitations && rv.limitations.length > 0 && (
                <Row k={rv.status === "UNAVAILABLE" ? "Why unavailable" : "Limitations"}>
                  <ul className="list-disc pl-4">{rv.limitations.map((x, i) => <li key={i}>{x}</li>)}</ul>
                </Row>
              )}
            </dl>
            <p className="mt-8 border-t hairline pt-4 text-[0.7rem] text-muted">Flight simulation reference only — not for real-world flight planning or operations.</p>
          </aside>
        </div>
      )}
    </Ctx.Provider>
  );
}

function Row({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[96px_1fr] gap-3">
      <dt className="label-caps pt-0.5">{k}</dt>
      <dd className="text-navy-900">{children}</dd>
    </div>
  );
}

/** A value with its status; click to inspect provenance. */
export function Value({ label, rv, className, context, badge = "dot" }: { label: string; rv: ReliableValue; className?: string; context?: string; badge?: "dot" | "full" | "none" }) {
  const inspect = useInspect();
  const { settings } = useApp();
  const text = fmtRv(rv, settings);
  const color = rv.status === "VERIFIED" ? "#1d8a4e" : rv.status === "ESTIMATED" ? "#b7791f" : "#8a94a6";
  return (
    <button
      type="button"
      onClick={() => inspect({ label, rv, context })}
      title={`${rv.status} — click for source`}
      className={cx("focus-ring group inline-flex max-w-full items-center gap-1.5 rounded px-1 -mx-1 text-left tabular hover:bg-navy-50", rv.status === "UNAVAILABLE" && "text-unavailable", className)}
    >
      {badge === "dot" && <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: color }} aria-hidden />}
      <span className={cx("truncate", rv.status === "ESTIMATED" && "italic")}>{text}</span>
      {badge === "full" && <ReliabilityBadge status={rv.status} compact />}
    </button>
  );
}
