"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { AppProvider, useApp } from "@/lib/state/store";
import { InspectorProvider } from "./Inspector";
import { cx } from "./ui";

const NAV = [
  { href: "/", label: "Home" },
  { href: "/import", label: "Import flight plan" },
  { href: "/aircraft", label: "Aircraft" },
  { href: "/profile", label: "Flight profile" },
  { href: "/database", label: "Aircraft database" },
  { href: "/settings", label: "Settings" },
];

function Logo() {
  return (
    <Link href="/" className="flex items-center gap-3 focus-ring rounded">
      <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden>
        <rect width="34" height="34" rx="7" fill="#0b1f3a" />
        <path d="M5 25 L12 13 L22 13 L29 25" fill="none" stroke="#4fb3bf" strokeWidth="2.2" strokeLinejoin="round" />
        <path d="M5 25 H29" stroke="#ffffff" strokeOpacity=".35" strokeWidth="1" />
        <circle cx="12" cy="13" r="1.8" fill="#fff" />
        <circle cx="22" cy="13" r="1.8" fill="#fff" />
      </svg>
      <div className="leading-tight">
        <div className="text-[0.95rem] font-bold tracking-[0.14em] text-navy-900">FLIGHT PROFILE</div>
        <div className="text-[0.58rem] font-semibold tracking-[0.2em] text-muted">SIMBRIEF FLIGHT PLAN ANALYZER</div>
      </div>
    </Link>
  );
}

function Nav() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const { plan } = useApp();
  return (
    <header className="sticky top-0 z-40 border-b hairline bg-white/95 backdrop-blur no-print">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-6 px-5">
        <Logo />
        <nav className="hidden items-center gap-1 lg:flex" aria-label="Main">
          {NAV.map((n) => {
            const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
            return (
              <Link key={n.href} href={n.href} className={cx("focus-ring rounded-md px-3 py-2 text-[0.8rem] font-medium transition", active ? "bg-navy-900 text-white" : "text-navy-800 hover:bg-navy-50")}>
                {n.label}
              </Link>
            );
          })}
        </nav>
        <div className="hidden items-center gap-2 text-xs text-muted xl:flex">
          {plan ? <span className="rounded border hairline px-2 py-1 font-mono">{plan.origin.icao ?? "?"} → {plan.destination.icao ?? "?"}</span> : <span>No plan loaded</span>}
        </div>
        <button className="focus-ring rounded-md border hairline px-3 py-2 text-sm lg:hidden" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Menu">☰</button>
      </div>
      {open && (
        <nav className="border-t hairline bg-white px-5 py-2 lg:hidden">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} onClick={() => setOpen(false)} className={cx("block rounded px-3 py-2.5 text-sm", path === n.href ? "bg-navy-50 font-semibold" : "")}>
              {n.label}
            </Link>
          ))}
        </nav>
      )}
    </header>
  );
}

export function Stepper({ current }: { current: 1 | 2 | 3 | 4 }) {
  const { plan, confirmed, selection } = useApp();
  const steps = [
    { n: 1, label: "Import", href: "/import", done: !!plan },
    { n: 2, label: "Confirm", href: "/import#confirm", done: confirmed },
    { n: 3, label: "Aircraft", href: "/aircraft", done: !!selection },
    { n: 4, label: "Profile", href: "/profile", done: false },
  ];
  return (
    <ol className="mb-6 flex flex-wrap items-center gap-2 text-xs no-print" aria-label="Workflow">
      {steps.map((s, i) => (
        <li key={s.n} className="flex items-center gap-2">
          <Link href={s.href} className={cx("focus-ring flex items-center gap-2 rounded-full border px-3 py-1.5 font-medium", s.n === current ? "border-navy-900 bg-navy-900 text-white" : s.done ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "hairline bg-white text-muted")}>
            <span className="tabular">{s.done && s.n !== current ? "✓" : s.n}</span> {s.label}
          </Link>
          {i < steps.length - 1 && <span className="h-px w-6 bg-line-strong" />}
        </li>
      ))}
    </ol>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  return (
    <AppProvider>
      <InspectorProvider>
        <Nav />
        <main className="mx-auto max-w-[1440px] px-5 py-8">{children}</main>
        <footer className="border-t hairline bg-white no-print">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-5 py-5 text-xs text-muted">
            <span><strong className="text-navy-900">For flight simulation use only.</strong> Not for real-world flight planning, navigation or aircraft operation.</span>
            <span>Not affiliated with SimBrief, Navigraph, aircraft manufacturers or add-on developers.</span>
          </div>
        </footer>
      </InspectorProvider>
    </AppProvider>
  );
}
