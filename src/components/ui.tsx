"use client";
import Link from "next/link";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import type { Reliability } from "@/lib/reliability";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export function PageHeader({ kicker, title, children, actions }: { kicker?: string; title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b hairline pb-5">
      <div>
        {kicker && <div className="label-caps mb-1.5">{kicker}</div>}
        <h1 className="text-2xl font-semibold tracking-tight text-navy-900">{title}</h1>
        {children && <div className="mt-1.5 max-w-3xl text-sm text-muted">{children}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2 no-print">{actions}</div>}
    </div>
  );
}

export function Card({ title, kicker, children, className, actions, id }: { title?: string; kicker?: string; children: ReactNode; className?: string; actions?: ReactNode; id?: string }) {
  return (
    <section id={id} className={cx("panel fade-in", className)}>
      {(title || actions) && (
        <header className="flex items-center justify-between gap-3 border-b hairline px-5 py-3">
          <div>
            {kicker && <div className="label-caps">{kicker}</div>}
            {title && <h2 className="text-[0.95rem] font-semibold text-navy-900">{title}</h2>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2 no-print">{actions}</div>}
        </header>
      )}
      <div className="p-5">{children}</div>
    </section>
  );
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "danger"; size?: "sm" | "md" };
export function Button({ variant = "secondary", size = "md", className, ...p }: BtnProps) {
  return (
    <button
      {...p}
      className={cx(
        "focus-ring inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition disabled:cursor-not-allowed disabled:opacity-45",
        size === "sm" ? "h-8 px-3 text-xs" : "h-10 px-4 text-sm",
        variant === "primary" && "bg-navy-900 text-white hover:bg-navy-800",
        variant === "secondary" && "border border-line-strong bg-white text-navy-900 hover:border-navy-500 hover:bg-navy-50",
        variant === "ghost" && "text-navy-700 hover:bg-navy-50",
        variant === "danger" && "border border-red-200 bg-white text-red-700 hover:bg-red-50",
        className,
      )}
    />
  );
}

export function LinkButton({ href, children, variant = "secondary", className }: { href: string; children: ReactNode; variant?: "primary" | "secondary"; className?: string }) {
  return (
    <Link
      href={href}
      className={cx(
        "focus-ring inline-flex h-10 items-center justify-center gap-1.5 rounded-md px-4 text-sm font-medium transition",
        variant === "primary" ? "bg-navy-900 text-white hover:bg-navy-800" : "border border-line-strong bg-white text-navy-900 hover:border-navy-500 hover:bg-navy-50",
        className,
      )}
    >
      {children}
    </Link>
  );
}

const REL_STYLE: Record<Reliability, string> = {
  VERIFIED: "bg-emerald-50 text-verified border-emerald-200",
  ESTIMATED: "bg-amber-50 text-estimated border-amber-200",
  UNAVAILABLE: "bg-slate-50 text-unavailable border-slate-200",
};
export const REL_DOT: Record<Reliability, string> = { VERIFIED: "#1d8a4e", ESTIMATED: "#b7791f", UNAVAILABLE: "#8a94a6" };

export function ReliabilityBadge({ status, compact }: { status: Reliability; compact?: boolean }) {
  return (
    <span className={cx("inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[0.6rem] font-semibold tracking-wider", REL_STYLE[status])}>
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: REL_DOT[status] }} />
      {compact ? status[0] : status}
    </span>
  );
}

export function Notice({ tone = "info", title, children }: { tone?: "info" | "warn" | "error" | "ok"; title?: string; children: ReactNode }) {
  const s = {
    info: "border-navy-100 bg-navy-50 text-navy-800",
    warn: "border-amber-200 bg-amber-50 text-amber-900",
    error: "border-red-200 bg-red-50 text-red-800",
    ok: "border-emerald-200 bg-emerald-50 text-emerald-900",
  }[tone];
  return (
    <div className={cx("rounded-md border px-4 py-3 text-sm", s)} role={tone === "error" ? "alert" : undefined}>
      {title && <div className="mb-0.5 font-semibold">{title}</div>}
      <div>{children}</div>
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="label-caps mb-1 block">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export const inputCls =
  "focus-ring h-10 w-full rounded-md border border-line-strong bg-white px-3 text-sm text-navy-900 placeholder:text-slate-400 hover:border-navy-500 disabled:bg-slate-50";

export function Spinner() {
  return <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" aria-label="Loading" />;
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="label-caps">{label}</div>
      <div className="mt-0.5 truncate text-base font-semibold tabular text-navy-900">{value}</div>
      {sub && <div className="truncate text-xs text-muted">{sub}</div>}
    </div>
  );
}
