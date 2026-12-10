"use client";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Button, Card, Field, inputCls, Notice, PageHeader } from "@/components/ui";
import { ValuesTable } from "@/components/ValuesTable";
import { CATEGORIES, PERF_KEYS, SIMULATORS, type PerfKey, type PerfValue } from "@/lib/aircraft/types";
import { useApp } from "@/lib/state/store";

const today = () => new Date().toISOString().slice(0, 10);

function useAdminApi() {
  const [token, setToken] = useState("");
  const [name, setName] = useState("");
  const [ok, setOk] = useState(false);
  useEffect(() => {
    const t = sessionStorage.getItem("fp.adminToken") ?? "";
    const n = sessionStorage.getItem("fp.adminName") ?? "";
    setToken(t); setName(n);
    // re-validate a token stored earlier in this browser session
    if (t) void call({ op: "ping" }, { token: t, name: n }).then(() => setOk(true)).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const headers = (o?: { token: string; name: string }) => ({ "Content-Type": "application/json", "x-admin-token": o?.token ?? token, "x-admin-name": (o?.name ?? name) || "admin" });
  async function call(body: unknown, o?: { token: string; name: string }) {
    const r = await fetch("/api/aircraft/admin", { method: "POST", headers: headers(o), body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error([j.error, ...(j.issues ?? [])].filter(Boolean).join(" — ") || `HTTP ${r.status}`);
    return j;
  }
  async function login() {
    sessionStorage.setItem("fp.adminToken", token); sessionStorage.setItem("fp.adminName", name);
    await call({ op: "ping" }); setOk(true);
  }
  return { token, setToken, name, setName, ok, setOk, call, login, headers };
}

function AdminInner() {
  const { db, reloadDb } = useApp();
  const api = useAdminApi();
  const params = useSearchParams();
  const [msg, setMsg] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [variantId, setVariantId] = useState(params.get("variant") ?? "");
  const [history, setHistory] = useState<{ at: string; actor: string; action: string; entity: string; entityId: string }[] | null>(null);

  const run = async (fn: () => Promise<unknown>, done: string) => {
    setMsg(null);
    try { await fn(); await reloadDb(); setMsg({ tone: "ok", text: done }); return true; }
    catch (e) { setMsg({ tone: "error", text: (e as Error).message }); return false; }
  };

  if (!db) return <p className="text-sm text-muted">Loading…</p>;
  const variant = db.variants.find((v) => v.id === variantId);
  const impls = db.implementations.filter((i) => i.variantId === variantId);

  return (
    <>
      <PageHeader kicker="Aircraft database" title="Administrator editor">Add aircraft, variants, simulator implementations, documentation and sourced performance values. Every change is written to the version history.</PageHeader>
      {!api.ok ? (
        <Card title="Administrator access" className="max-w-xl">
          <p className="mb-4 text-sm text-muted">Editing requires the server&apos;s <code>FP_ADMIN_TOKEN</code>. The token is kept for this browser session only.</p>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void api.login().catch((err) => setMsg({ tone: "error", text: (err as Error).message })); }}>
            <Field label="Admin token"><input type="password" className={inputCls} value={api.token} onChange={(e) => api.setToken(e.target.value)} autoComplete="current-password" /></Field>
            <Field label="Your name (recorded in history)"><input className={inputCls} value={api.name} onChange={(e) => api.setName(e.target.value)} /></Field>
            <Button variant="primary" type="submit">Sign in</Button>
          </form>
          {msg && <div className="mt-4"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
        </Card>
      ) : (
        <div className="space-y-6">
          {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
          <div className="grid gap-6 xl:grid-cols-3">
            <ManufacturerForm onSave={(d) => run(() => api.call({ op: "upsertManufacturer", data: d }), "Manufacturer saved.")} />
            <VariantForm manufacturers={db.manufacturers} initial={variant} onSave={(d) => run(() => api.call({ op: "upsertVariant", data: d }), "Variant saved.")} />
            <ImplementationForm variants={db.variants} variantId={variantId} onSave={(d) => run(() => api.call({ op: "upsertImplementation", data: d }), "Add-on implementation saved.")} />
          </div>

          <Card title="Performance values" actions={
            <select className={inputCls + " !h-8 !w-72 text-xs"} value={variantId} onChange={(e) => setVariantId(e.target.value)}>
              <option value="">Choose variant…</option>
              {db.variants.map((v) => <option key={v.id} value={v.id}>{db.manufacturers.find((m) => m.id === v.manufacturerId)?.name} {v.name}</option>)}
            </select>}>
            {!variant ? <p className="text-sm text-muted">Choose a variant to manage its values.</p> : (
              <div className="space-y-6">
                {[{ target: "variant" as const, id: variant.id, title: `${variant.name} — real-aircraft reference`, values: variant.values }, ...impls.map((i) => ({ target: "implementation" as const, id: i.id, title: `${i.product} (${i.developer})`, values: i.values }))].map((o) => (
                  <div key={o.id}>
                    <div className="mb-2 flex items-center justify-between">
                      <h3 className="font-semibold">{o.title}</h3>
                      {o.target === "implementation" && <Button size="sm" variant="danger" onClick={() => confirm(`Delete ${o.title}?`) && run(() => api.call({ op: "deleteImplementation", id: o.id }), "Implementation deleted.")}>Delete add-on</Button>}
                    </div>
                    <ValuesTable values={o.values} db={db} actions={(v) => (
                      <div className="flex justify-end gap-1">
                        {v.status !== "verified" && <Button size="sm" onClick={() => run(() => api.call({ op: "markVerified", target: o.target, targetId: o.id, valueId: v.id, lastChecked: today(), checkedBy: api.name || undefined }), "Marked verified.")}>Verify</Button>}
                        <Button size="sm" variant="danger" onClick={() => confirm("Delete this value?") && run(() => api.call({ op: "deleteValue", target: o.target, targetId: o.id, valueId: v.id }), "Value deleted.")}>✕</Button>
                      </div>
                    )} />
                  </div>
                ))}
                <ValueForm targets={[{ target: "variant", id: variant.id, label: `${variant.name} (real aircraft)` }, ...impls.map((i) => ({ target: "implementation" as const, id: i.id, label: i.product }))]} documents={db.documents} onSave={(t, id, d) => run(() => api.call({ op: "upsertValue", target: t, targetId: id, data: d }), "Value saved.")} />
              </div>
            )}
          </Card>

          <div className="grid gap-6 xl:grid-cols-2">
            <DocUpload variants={db.variants} implementations={db.implementations} headers={api.headers} onDone={(ok, t) => { setMsg({ tone: ok ? "ok" : "error", text: t }); if (ok) void reloadDb(); }} />
            <Card title="Version history" actions={<Button size="sm" onClick={async () => { const r = await fetch("/api/aircraft/history", { headers: api.headers() }); setHistory(r.ok ? await r.json() : []); }}>Load</Button>}>
              {!history ? <p className="text-sm text-muted">Every create, update, verification and deletion is recorded with before/after snapshots.</p> : history.length === 0 ? <p className="text-sm text-muted">No changes recorded yet.</p> : (
                <ul className="max-h-80 divide-y hairline overflow-y-auto text-xs">{history.map((h, i) => <li key={i} className="flex justify-between gap-3 py-1.5"><span><strong>{h.action}</strong> {h.entity} <code>{h.entityId}</code></span><span className="text-muted">{h.actor} · {h.at.slice(0, 16).replace("T", " ")}</span></li>)}</ul>
              )}
            </Card>
          </div>
        </div>
      )}
    </>
  );
}

function ManufacturerForm({ onSave }: { onSave: (d: { id: string; name: string; country?: string }) => Promise<boolean> }) {
  const [f, setF] = useState({ id: "", name: "", country: "" });
  return (
    <Card title="Add / edit manufacturer">
      <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); if (await onSave({ ...f, country: f.country || undefined })) setF({ id: "", name: "", country: "" }); }}>
        <Field label="Id (slug)"><input className={inputCls} value={f.id} onChange={(e) => setF({ ...f, id: e.target.value.toLowerCase() })} required /></Field>
        <Field label="Name"><input className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></Field>
        <Field label="Country"><input className={inputCls} value={f.country} onChange={(e) => setF({ ...f, country: e.target.value })} /></Field>
        <Button type="submit" variant="primary">Save manufacturer</Button>
      </form>
    </Card>
  );
}

function VariantForm({ manufacturers, initial, onSave }: { manufacturers: { id: string; name: string }[]; initial?: { id: string; manufacturerId: string; family: string; name: string; icaoType: string | null; category: string; engines?: string }; onSave: (d: unknown) => Promise<boolean> }) {
  const blank = { id: "", manufacturerId: manufacturers[0]?.id ?? "", family: "", name: "", icaoType: "", category: CATEGORIES[0] as string, engines: "" };
  const [f, setF] = useState(blank);
  useEffect(() => { if (initial) setF({ ...blank, ...initial, icaoType: initial.icaoType ?? "", engines: initial.engines ?? "" }); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [initial?.id]);
  return (
    <Card title={initial && f.id === initial.id ? `Edit variant ${initial.name}` : "Add variant"}>
      <form className="grid grid-cols-2 gap-3" onSubmit={(e) => { e.preventDefault(); void onSave({ ...f, icaoType: f.icaoType || null, engines: f.engines || undefined }); }}>
        <Field label="Id (slug)"><input className={inputCls} value={f.id} onChange={(e) => setF({ ...f, id: e.target.value.toLowerCase() })} required /></Field>
        <Field label="Manufacturer"><select className={inputCls} value={f.manufacturerId} onChange={(e) => setF({ ...f, manufacturerId: e.target.value })}>{manufacturers.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></Field>
        <Field label="Family"><input className={inputCls} value={f.family} onChange={(e) => setF({ ...f, family: e.target.value })} required /></Field>
        <Field label="Variant name"><input className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></Field>
        <Field label="ICAO type"><input className={inputCls} value={f.icaoType} onChange={(e) => setF({ ...f, icaoType: e.target.value.toUpperCase() })} maxLength={4} /></Field>
        <Field label="Category"><select className={inputCls} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
        <div className="col-span-2"><Field label="Engines"><input className={inputCls} value={f.engines} onChange={(e) => setF({ ...f, engines: e.target.value })} /></Field></div>
        <div className="col-span-2 flex gap-2"><Button type="submit" variant="primary">Save variant</Button><Button type="button" variant="ghost" onClick={() => setF(blank)}>New</Button></div>
      </form>
    </Card>
  );
}

function ImplementationForm({ variants, variantId, onSave }: { variants: { id: string; name: string }[]; variantId: string; onSave: (d: unknown) => Promise<boolean> }) {
  const [f, setF] = useState({ id: "", variantId, developer: "", product: "", simulators: [] as string[], isDefault: false, notes: "" });
  useEffect(() => setF((x) => ({ ...x, variantId: variantId || x.variantId })), [variantId]);
  return (
    <Card title="Add simulator implementation (add-on)">
      <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); if (await onSave({ ...f, notes: f.notes || undefined })) setF({ ...f, id: "", product: "", notes: "" }); }}>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Id (slug)"><input className={inputCls} value={f.id} onChange={(e) => setF({ ...f, id: e.target.value.toLowerCase() })} required /></Field>
          <Field label="Variant"><select className={inputCls} value={f.variantId} onChange={(e) => setF({ ...f, variantId: e.target.value })} required><option value="">—</option>{variants.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></Field>
          <Field label="Developer"><input className={inputCls} value={f.developer} onChange={(e) => setF({ ...f, developer: e.target.value })} required /></Field>
          <Field label="Product"><input className={inputCls} value={f.product} onChange={(e) => setF({ ...f, product: e.target.value })} required /></Field>
        </div>
        <div className="flex flex-wrap gap-3 text-xs">{SIMULATORS.map((s) => <label key={s.id} className="flex items-center gap-1"><input type="checkbox" checked={f.simulators.includes(s.id)} onChange={(e) => setF({ ...f, simulators: e.target.checked ? [...f.simulators, s.id] : f.simulators.filter((x) => x !== s.id) })} />{s.name.replace("Microsoft Flight Simulator", "MSFS")}</label>)}</div>
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={f.isDefault} onChange={(e) => setF({ ...f, isDefault: e.target.checked })} /> Simulator default aircraft</label>
        <Field label="Notes"><input className={inputCls} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
        <Button type="submit" variant="primary">Save implementation</Button>
      </form>
    </Card>
  );
}

function ValueForm({ targets, documents, onSave }: { targets: { target: "variant" | "implementation"; id: string; label: string }[]; documents: { id: string; title: string }[]; onSave: (t: "variant" | "implementation", id: string, d: Partial<PerfValue>) => Promise<boolean> }) {
  const [t, setT] = useState(0);
  const [key, setKey] = useState<PerfKey>("vmo");
  const def = PERF_KEYS[key];
  const blank = { value: "", configuration: "", conditions: "", title: "", reference: "", url: "", documentId: "", status: "unverified" as "verified" | "unverified", lastChecked: "", notes: "" };
  const [f, setF] = useState(blank);
  return (
    <form className="rounded-lg border hairline bg-surface p-4" onSubmit={async (e) => {
      e.preventDefault();
      const tgt = targets[t];
      const ok = await onSave(tgt.target, tgt.id, {
        key, unit: def.unit, value: def.kind === "number" ? Number(f.value) : f.value,
        configuration: f.configuration || undefined, conditions: f.conditions || undefined, notes: f.notes || undefined,
        source: { title: f.title, reference: f.reference || undefined, url: f.url || undefined, documentId: f.documentId || undefined },
        status: f.status, lastChecked: f.lastChecked || undefined,
      });
      if (ok) setF(blank);
    }}>
      <h3 className="mb-3 font-semibold">Add performance value</h3>
      <div className="grid gap-3 md:grid-cols-3">
        <Field label="Applies to"><select className={inputCls} value={t} onChange={(e) => setT(Number(e.target.value))}>{targets.map((x, i) => <option key={x.id} value={i}>{x.label}</option>)}</select></Field>
        <Field label="Quantity"><select className={inputCls} value={key} onChange={(e) => setKey(e.target.value as PerfKey)}>{(Object.keys(PERF_KEYS) as PerfKey[]).map((k) => <option key={k} value={k}>{PERF_KEYS[k].label}</option>)}</select></Field>
        <Field label={`Value${def.unit ? ` (${def.unit})` : ""}`}><input className={inputCls} value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} inputMode={def.kind === "number" ? "decimal" : undefined} required /></Field>
        <Field label="Configuration" hint={"needsConfig" in def && def.needsConfig ? "Required for this quantity" : "e.g. CONF 3, Flaps 15"}><input className={inputCls} value={f.configuration} onChange={(e) => setF({ ...f, configuration: e.target.value })} /></Field>
        <Field label="Conditions"><input className={inputCls} value={f.conditions} onChange={(e) => setF({ ...f, conditions: e.target.value })} placeholder="weight, altitude, engine…" /></Field>
        <Field label="Notes / limitations"><input className={inputCls} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
        <Field label="Source title *"><input className={inputCls} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required minLength={3} placeholder="Document name" /></Field>
        <Field label="Section / page / revision"><input className={inputCls} value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></Field>
        <Field label="Source URL"><input className={inputCls} value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} type="url" /></Field>
        <Field label="Linked document"><select className={inputCls} value={f.documentId} onChange={(e) => setF({ ...f, documentId: e.target.value })}><option value="">—</option>{documents.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}</select></Field>
        <Field label="Status" hint="Only verified values are used in profiles."><select className={inputCls} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as "verified" | "unverified", lastChecked: e.target.value === "verified" && !f.lastChecked ? today() : f.lastChecked })}><option value="unverified">Unverified (stored, not used)</option><option value="verified">Verified against the source</option></select></Field>
        <Field label="Date checked"><input type="date" className={inputCls} value={f.lastChecked} onChange={(e) => setF({ ...f, lastChecked: e.target.value })} /></Field>
      </div>
      <Button type="submit" variant="primary" className="mt-4">Save value</Button>
    </form>
  );
}

function DocUpload({ variants, implementations, headers, onDone }: { variants: { id: string; name: string }[]; implementations: { id: string; product: string }[]; headers: () => Record<string, string>; onDone: (ok: boolean, text: string) => void }) {
  const [title, setTitle] = useState("");
  const [target, setTarget] = useState("");
  const [file, setFile] = useState<File | null>(null);
  return (
    <Card title="Upload aircraft documentation">
      <form className="space-y-3" onSubmit={async (e) => {
        e.preventDefault();
        if (!file) return;
        const fd = new FormData();
        fd.set("file", file); fd.set("title", title);
        if (target.startsWith("v:")) fd.set("variantId", target.slice(2));
        if (target.startsWith("i:")) fd.set("implementationId", target.slice(2));
        const h = headers(); delete h["Content-Type"];
        const r = await fetch("/api/aircraft/docs", { method: "POST", headers: h, body: fd });
        const j = await r.json().catch(() => ({}));
        onDone(r.ok, r.ok ? "Document uploaded. It can now be linked to values as their source." : j.error ?? `HTTP ${r.status}`);
        if (r.ok) { setTitle(""); setFile(null); }
      }}>
        <Field label="Title"><input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} required /></Field>
        <Field label="Related aircraft"><select className={inputCls} value={target} onChange={(e) => setTarget(e.target.value)}><option value="">General</option><optgroup label="Variants">{variants.map((v) => <option key={v.id} value={`v:${v.id}`}>{v.name}</option>)}</optgroup><optgroup label="Add-ons">{implementations.map((i) => <option key={i.id} value={`i:${i.id}`}>{i.product}</option>)}</optgroup></select></Field>
        <Field label="File (PDF, TXT, PNG, JPEG · max 15 MB)"><input type="file" accept=".pdf,.txt,.png,.jpg,.jpeg" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="text-sm" required /></Field>
        <Button type="submit" variant="primary" disabled={!file}>Upload</Button>
      </form>
    </Card>
  );
}

export default function AdminPage() {
  return <Suspense><AdminInner /></Suspense>;
}
