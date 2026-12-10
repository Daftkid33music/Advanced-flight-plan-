"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { MAX_OFP_BYTES, OfpParseError, parseOfp, parseOfpText } from "@/lib/simbrief/parser";
import type { FlightPlan } from "@/lib/simbrief/types";
import { useApp } from "@/lib/state/store";
import { Button, cx, Field, inputCls, Notice, Spinner } from "./ui";

export function useImport() {
  const { setPlan } = useApp();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<null | "file" | "simbrief" | "sample">(null);

  const accept = (p: FlightPlan) => { setPlan(p); setError(null); return p; };

  async function fromFile(file: File) {
    setError(null);
    if (!/\.json$/i.test(file.name) && file.type !== "application/json") { setError("Please choose a .json file (SimBrief OFP in JSON format)."); return null; }
    if (file.size > MAX_OFP_BYTES) { setError("File is larger than 10 MB and was rejected."); return null; }
    setBusy("file");
    try {
      return accept(parseOfpText(await file.text(), { importMethod: "file", fileName: file.name }));
    } catch (e) {
      setError(e instanceof OfpParseError ? e.message : `Import failed: ${(e as Error).message}`);
      return null;
    } finally { setBusy(null); }
  }

  async function fromSimbrief(username: string, userid: string) {
    setError(null);
    if (!username.trim() && !userid.trim()) { setError("Enter your SimBrief username or user ID."); return null; }
    setBusy("simbrief");
    try {
      const qs = userid.trim() ? `userid=${encodeURIComponent(userid.trim())}` : `username=${encodeURIComponent(username.trim())}`;
      const r = await fetch(`/api/simbrief?${qs}`, { cache: "no-store" });
      const body = await r.json().catch(() => ({}));
      if (!r.ok || !body.ofp) throw new OfpParseError(body.error ?? `Request failed (HTTP ${r.status}).`);
      return accept(parseOfp(body.ofp, { importMethod: "simbrief" }));
    } catch (e) {
      setError(e instanceof OfpParseError ? e.message : `Could not fetch from SimBrief: ${(e as Error).message}`);
      return null;
    } finally { setBusy(null); }
  }

  async function sample() {
    setBusy("sample");
    try {
      const r = await fetch("/samples/synthetic-ofp.json");
      return accept(parseOfpText(await r.text(), { importMethod: "sample", fileName: "synthetic-ofp.json" }));
    } catch (e) { setError((e as Error).message); return null; } finally { setBusy(null); }
  }
  return { fromFile, fromSimbrief, sample, error, busy, setError };
}

export function ImportPanel({ after = "/import#confirm", compact }: { after?: string; compact?: boolean }) {
  const router = useRouter();
  const { settings, updateSettings } = useApp();
  const { fromFile, fromSimbrief, sample, error, busy } = useImport();
  const [drag, setDrag] = useState(false);
  const [username, setUsername] = useState(settings.simbriefUsername);
  const [userid, setUserid] = useState(settings.simbriefUserId);
  const [remember, setRemember] = useState(true);
  const fileRef = useRef<HTMLInputElement>(null);
  const go = (p: FlightPlan | null) => { if (p) router.push(after); };

  return (
    <div className="space-y-4">
      <div className={cx("grid gap-4", compact ? "md:grid-cols-2" : "lg:grid-cols-2")}>
        {/* Option A */}
        <div className="panel p-5">
          <div className="label-caps">Option A</div>
          <h3 className="mt-0.5 font-semibold">Import a SimBrief JSON file</h3>
          <p className="mt-1 text-xs text-muted">In SimBrief, download the OFP in JSON format (or save the API JSON response) and drop it here. The file is parsed in your browser and never executed.</p>
          <div
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) void fromFile(f).then(go); }}
            onClick={() => fileRef.current?.click()}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && fileRef.current?.click()}
            role="button"
            tabIndex={0}
            className={cx("focus-ring mt-4 flex h-36 cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed text-sm transition", drag ? "border-navy-600 bg-navy-50" : "border-line-strong hover:border-navy-500 hover:bg-navy-50/50")}
          >
            {busy === "file" ? <Spinner /> : (
              <>
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#2d5a96" strokeWidth="1.6" aria-hidden><path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>
                <span className="mt-2 font-medium">Drop JSON file or click to browse</span>
                <span className="text-xs text-muted">.json · max 10 MB</span>
              </>
            )}
          </div>
          <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void fromFile(f).then(go); }} />
        </div>

        {/* Option B */}
        <form
          className="panel p-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (remember) updateSettings({ simbriefUsername: username.trim(), simbriefUserId: userid.trim() });
            void fromSimbrief(username, userid).then(go);
          }}
        >
          <div className="label-caps">Option B</div>
          <h3 className="mt-0.5 font-semibold">Fetch your latest SimBrief flight plan</h3>
          <p className="mt-1 text-xs text-muted">Uses SimBrief&apos;s public OFP fetch endpoint. Only your username or numeric user ID is needed; no FLIGHT PROFILE account and no password.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Field label="SimBrief username"><input className={inputCls} value={username} onChange={(e) => setUsername(e.target.value)} placeholder="e.g. your_username" autoComplete="off" /></Field>
            <Field label="or user / pilot ID" hint="Takes priority if both are set."><input className={inputCls} value={userid} onChange={(e) => setUserid(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="123456" /></Field>
          </div>
          <label className="mt-3 flex items-center gap-2 text-xs text-muted"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Remember on this device</label>
          <Button type="submit" variant="primary" className="mt-4 w-full" disabled={busy !== null}>
            {busy === "simbrief" ? <><Spinner /> Fetching latest OFP…</> : "Fetch latest flight plan"}
          </Button>
        </form>
      </div>
      {error && <Notice tone="error" title="Import failed">{error}</Notice>}
      <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
        <span>No OFP at hand?</span>
        <Button size="sm" variant="ghost" onClick={() => void sample().then(go)} disabled={busy !== null}>Load synthetic demo plan</Button>
        <span>(fictional airports and waypoints, clearly labelled as test data)</span>
      </div>
    </div>
  );
}
