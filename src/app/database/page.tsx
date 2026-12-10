"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { Card, cx, Field, inputCls, LinkButton, Notice, PageHeader, Stat } from "@/components/ui";
import { staleOrPending, ValuesTable } from "@/components/ValuesTable";
import { countValues } from "@/lib/aircraft/resolve";
import { CATEGORIES, SIMULATORS } from "@/lib/aircraft/types";
import { useApp } from "@/lib/state/store";

function DatabaseInner() {
  const { db, dbError } = useApp();
  const params = useSearchParams();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [mfr, setMfr] = useState("all");
  const [cat, setCat] = useState("all");
  const [sim, setSim] = useState("all");
  const [dev, setDev] = useState("all");
  const variantId = params.get("variant");

  const developers = useMemo(() => (db ? [...new Set(db.implementations.map((i) => i.developer))].sort() : []), [db]);
  const rows = useMemo(() => {
    if (!db) return [];
    const ql = q.trim().toLowerCase();
    return db.variants.filter((v) => {
      const impls = db.implementations.filter((i) => i.variantId === v.id);
      const m = db.manufacturers.find((x) => x.id === v.manufacturerId)?.name ?? "";
      if (mfr !== "all" && v.manufacturerId !== mfr) return false;
      if (cat !== "all" && v.category !== cat) return false;
      if (sim !== "all" && !impls.some((i) => i.simulators.includes(sim as never))) return false;
      if (dev !== "all" && !impls.some((i) => i.developer === dev)) return false;
      if (ql && ![m, v.name, v.family, v.icaoType ?? "", ...impls.map((i) => `${i.product} ${i.developer}`)].join(" ").toLowerCase().includes(ql)) return false;
      return true;
    });
  }, [db, q, mfr, cat, sim, dev]);

  if (dbError) return <Notice tone="error">{dbError}</Notice>;
  if (!db) return <p className="text-sm text-muted">Loading…</p>;
  const counts = countValues(db);
  const selected = variantId ? db.variants.find((v) => v.id === variantId) : null;
  const review = [...db.variants.map((v) => ({ owner: `${v.name}`, id: v.id, values: v.values })), ...db.implementations.map((i) => ({ owner: `${i.product}`, id: i.variantId, values: i.values }))]
    .flatMap((o) => o.values.map((v) => ({ ...o, v, why: staleOrPending(v) }))).filter((x) => x.why);

  return (
    <>
      <PageHeader kicker="Reference data" title="Aircraft database" actions={<LinkButton href="/database/admin">Administrator editor</LinkButton>}>
        Real aircraft variants and their simulator add-on implementations. Values are used in profiles only when they carry a source and have been verified.
      </PageHeader>
      <div className="panel mb-6 grid grid-cols-2 gap-5 p-5 md:grid-cols-5">
        <Stat label="Manufacturers" value={db.manufacturers.length} />
        <Stat label="Variants" value={db.variants.length} />
        <Stat label="Add-on profiles" value={db.implementations.length} />
        <Stat label="Verified values" value={counts.verified} sub={counts.unverified ? `${counts.unverified} awaiting verification` : undefined} />
        <Stat label="Documents" value={db.documents.length} sub={`Updated ${db.updatedAt.startsWith("1970") ? "never (seed)" : new Date(db.updatedAt).toLocaleDateString()}`} />
      </div>
      <Notice tone="info" title="Coverage statement">
        This database does not claim universal coverage. The initial content identifies aircraft and add-ons only. Performance values are added by administrators, each with a cited source, and are shown as UNAVAILABLE until then.
      </Notice>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_1.1fr]">
        <Card title="Search">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Search"><input className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} placeholder="A320, B738, PMDG, Fenix…" /></Field>
            <Field label="Manufacturer"><select className={inputCls} value={mfr} onChange={(e) => setMfr(e.target.value)}><option value="all">All</option>{db.manufacturers.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></Field>
            <Field label="Simulator"><select className={inputCls} value={sim} onChange={(e) => setSim(e.target.value)}><option value="all">All</option>{SIMULATORS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
            <Field label="Add-on developer"><select className={inputCls} value={dev} onChange={(e) => setDev(e.target.value)}><option value="all">All</option>{developers.map((d) => <option key={d}>{d}</option>)}</select></Field>
            <Field label="Category"><select className={inputCls} value={cat} onChange={(e) => setCat(e.target.value)}><option value="all">All</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
          </div>
          <div className="mt-4 text-xs text-muted">{rows.length} variant(s)</div>
          <ul className="mt-2 max-h-[560px] divide-y hairline overflow-y-auto">
            {rows.map((v) => {
              const impls = db.implementations.filter((i) => i.variantId === v.id);
              const nv = v.values.filter((x) => x.status === "verified").length + impls.reduce((a, i) => a + i.values.filter((x) => x.status === "verified").length, 0);
              return (
                <li key={v.id}>
                  <button onClick={() => router.replace(`/database?variant=${v.id}`, { scroll: false })} className={cx("focus-ring flex w-full items-center justify-between gap-3 px-2 py-2.5 text-left hover:bg-navy-50", v.id === variantId && "bg-navy-50")}>
                    <div>
                      <div className="text-sm font-medium">{db.manufacturers.find((m) => m.id === v.manufacturerId)?.name} {v.name}</div>
                      <div className="text-xs text-muted">{v.family} · {v.category} · {impls.length} add-on profile(s)</div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono text-xs">{v.icaoType}</div>
                      <div className={cx("text-[0.68rem]", nv ? "text-verified" : "text-unavailable")}>{nv} verified</div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>

        <div className="space-y-6">
          {!selected ? <Card title="Performance documentation"><p className="text-sm text-muted">Select a variant to view its reference values, add-on implementations and documentation.</p></Card> : (
            <>
              <Card kicker={`${db.manufacturers.find((m) => m.id === selected.manufacturerId)?.name} · ${selected.family}`} title={`${selected.name}${selected.icaoType ? ` (${selected.icaoType})` : ""}`}
                actions={<Link className="text-xs text-navy-600 underline" href={`/database/admin?variant=${selected.id}`}>Edit</Link>}>
                <div className="label-caps mb-2">Real-aircraft reference values</div>
                <ValuesTable values={selected.values} db={db} />
                <p className="mt-2 text-[0.7rem] text-muted">Variant values are used for an add-on only when the add-on has no value of its own, and the profile then shows a warning.</p>
              </Card>
              {db.implementations.filter((i) => i.variantId === selected.id).map((i) => (
                <Card key={i.id} kicker={`${i.developer}${i.isDefault ? " · simulator default" : ""}`} title={i.product}>
                  <div className="mb-3 flex flex-wrap gap-1.5">{i.simulators.map((s) => <span key={s} className="rounded border hairline px-2 py-0.5 text-[0.68rem]">{SIMULATORS.find((x) => x.id === s)?.name}</span>)}</div>
                  {i.notes && <p className="mb-3 text-sm text-muted">{i.notes}</p>}
                  <ValuesTable values={i.values} db={db} />
                </Card>
              ))}
              {db.documents.filter((d) => d.variantId === selected.id || db.implementations.some((i) => i.variantId === selected.id && i.id === d.implementationId)).length > 0 && (
                <Card title="Uploaded documentation">
                  <ul className="text-sm">{db.documents.filter((d) => d.variantId === selected.id || db.implementations.some((i) => i.variantId === selected.id && i.id === d.implementationId)).map((d) => <li key={d.id}><a className="text-navy-600 underline" href={`/api/aircraft/docs/${d.id}`}>{d.title}</a> <span className="text-xs text-muted">({Math.round(d.size / 1024)} KB, {d.uploadedAt.slice(0, 10)})</span></li>)}</ul>
                </Card>
              )}
            </>
          )}
          <Card kicker="Maintenance" title={`Review queue (${review.length})`}>
            {review.length === 0 ? <p className="text-sm text-muted">No unverified or outdated values. Verified values older than 365 days appear here.</p> : (
              <ul className="divide-y hairline text-sm">{review.map((r, i) => <li key={i} className="flex justify-between gap-3 py-2"><span><Link className="underline" href={`/database?variant=${r.id}`}>{r.owner}</Link>: {r.v.key} = {String(r.v.value)} {r.v.unit}</span><span className="text-xs text-estimated">{r.why}</span></li>)}</ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}

export default function DatabasePage() {
  return <Suspense><DatabaseInner /></Suspense>;
}
