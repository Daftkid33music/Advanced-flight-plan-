"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { GeneratedProfile, Phase, PhaseId, ProfilePoint } from "@/lib/engine/profile";
import { fmtDuration, fmtRv } from "@/lib/format";
import type { ReliableValue } from "@/lib/reliability";
import type { Settings } from "@/lib/state/settings";
import { cx } from "./ui";

const W = 1200;
const FONT = "Inter, 'IBM Plex Sans', 'Segoe UI', system-ui, sans-serif";
const NAVY = "#0b1f3a";
const MUTED = "#5f6f86";
const DOT: Record<ReliableValue["status"], string> = { VERIFIED: "#1d8a4e", ESTIMATED: "#b7791f", UNAVAILABLE: "#8a94a6" };

function niceStep(range: number, target: number) {
  const raw = range / target;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const r = raw / mag;
  return (r < 1.5 ? 1 : r < 3 ? 2 : r < 7 ? 5 : 10) * mag;
}

/** Which references to print inside a phase annotation (first known values win). */
const ANNOT_KEYS: Record<PhaseId, string[]> = {
  takeoff: ["Departure runway", "Est. take-off weight", "V1 / VR / V2"],
  initial_climb: ["Planned IAS", "Climb schedule IAS < FL100", "Avg vertical speed", "Altitude"],
  climb: ["Planned IAS", "Climb schedule Mach", "Crossover altitude", "Avg vertical speed"],
  cruise: ["Initial cruise altitude", "Cruise Mach", "Cruise TAS", "Cruise distance"],
  initial_descent: ["Descent schedule Mach", "Crossover altitude", "Avg vertical speed", "Altitude"],
  descent: ["Planned IAS", "Descent schedule IAS", "Avg vertical speed", "Altitude"],
  approach: ["Planned IAS", "Descent schedule IAS < FL100", "Avg vertical speed", "Est. landing weight"],
  final_approach: ["Approach speed", "Avg vertical speed", "Arrival runway"],
  landing: ["Landing speed reference", "Arrival runway", "Est. landing weight"],
};
const SHORT: Record<string, string> = {
  "Planned IAS (navlog)": "IAS",
  "Climb schedule IAS < FL100": "IAS < FL100",
  "Descent schedule IAS < FL100": "IAS < FL100",
  "Climb schedule IAS": "Sched IAS",
  "Climb schedule Mach": "Mach",
  "Descent schedule Mach": "Mach",
  "Descent schedule IAS": "Sched IAS",
  "Avg vertical speed": "V/S avg",
  "Crossover altitude": "Crossover",
  "Initial cruise altitude": "Cruise alt",
  "Cruise Mach (navlog)": "Mach",
  "Cruise TAS (navlog)": "TAS",
  "Cruise distance": "Distance",
  "Departure runway": "Runway",
  "Arrival runway": "Runway",
  "Est. take-off weight": "TOW",
  "Est. landing weight": "LDW",
  "V1 / VR / V2": "V1/VR/V2",
  "Approach speed (VAPP/VREF)": "VAPP/VREF",
  "Landing speed reference": "VREF",
};

export function annotationRefs(p: Phase) {
  const out: { label: string; rv: ReliableValue }[] = [];
  for (const k of ANNOT_KEYS[p.id]) {
    const r = p.refs.find((x) => x.label.startsWith(k));
    if (r && !out.includes(r)) out.push(r);
  }
  const cfg = p.configuration.find((c) => c.rv.status === "VERIFIED");
  if (cfg) out.push(cfg);
  return out.slice(0, 4);
}

interface Props {
  profile: GeneratedProfile;
  settings: Settings;
  selected?: PhaseId | null;
  onSelect?: (id: PhaseId | null) => void;
  /** static: no interactivity (export). compact: no annotation panels (small screens). */
  mode?: "full" | "compact" | "static";
  svgId?: string;
}

export function ProfileChart({ profile, settings, selected = null, onSelect, mode = "full", svgId }: Props) {
  const interactive = mode !== "static";
  const annotate = mode !== "compact";
  const H = annotate ? 660 : 400;
  const M = { l: 72, r: 28, t: annotate ? 168 : 24, b: annotate ? 178 : 46 };
  const plotW = W - M.l - M.r;
  const plotH = H - M.t - M.b;
  const total = profile.totalDistNm || 1;
  const [dom, setDom] = useState<[number, number]>([0, total]);
  useEffect(() => setDom([0, total]), [total]);
  const [hover, setHover] = useState<{ d: number; px: number; py: number } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ x: number; dom: [number, number] } | null>(null);

  const altF = settings.altitudeUnit === "m" ? 0.3048 : 1;
  const distF = settings.distanceUnit === "km" ? 1.852 : 1;
  const maxAlt = Math.max(profile.maxAltFt, 1000);
  const yStep = niceStep(maxAlt * altF, 8);
  const yMax = Math.ceil((maxAlt * 1.08 * altF) / yStep) * yStep;

  const x = useCallback((d: number) => M.l + ((d - dom[0]) / (dom[1] - dom[0])) * plotW, [dom, plotW, M.l]);
  const y = useCallback((ft: number) => M.t + plotH - ((ft * altF) / yMax) * plotH, [plotH, yMax, altF, M.t]);
  const invX = (px: number) => dom[0] + ((px - M.l) / plotW) * (dom[1] - dom[0]);

  const pts = profile.points;
  const linePath = useMemo(() => pts.map((p, i) => `${i ? "L" : "M"}${x(p.distNm).toFixed(1)},${y(p.altFt).toFixed(1)}`).join(""), [pts, x, y]);
  const areaPath = `${linePath}L${x(pts[pts.length - 1].distNm).toFixed(1)},${y(0)}L${x(pts[0].distNm).toFixed(1)},${y(0)}Z`;

  const altAt = (d: number) => {
    for (let i = 1; i < pts.length; i++) {
      if (d <= pts[i].distNm) {
        const a = pts[i - 1], b = pts[i];
        const f = b.distNm === a.distNm ? 0 : (d - a.distNm) / (b.distNm - a.distNm);
        return a.altFt + f * (b.altFt - a.altFt);
      }
    }
    return pts[pts.length - 1].altFt;
  };

  // ---------- zoom & pan ----------
  const zoom = useCallback((factor: number, center?: number) => {
    setDom(([a, b]) => {
      const c = center ?? (a + b) / 2;
      let span = Math.min(total, Math.max(total / 40, (b - a) * factor));
      let na = c - (c - a) * (span / (b - a));
      na = Math.max(0, Math.min(total - span, na));
      if (span >= total) { na = 0; span = total; }
      return [na, na + span];
    });
  }, [total]);

  useEffect(() => {
    const el = svgRef.current;
    if (!el || !interactive) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.shiftKey && Math.abs(e.deltaY) < 1) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const px = ((e.clientX - r.left) / r.width) * W;
      zoom(e.deltaY > 0 ? 1.2 : 1 / 1.2, Math.max(dom[0], Math.min(dom[1], invX(px))));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  });

  const toSvg = (e: React.MouseEvent) => {
    const r = svgRef.current!.getBoundingClientRect();
    return { px: ((e.clientX - r.left) / r.width) * W, py: ((e.clientY - r.top) / r.height) * H, cx: e.clientX - r.left, cy: e.clientY - r.top, w: r.width };
  };
  const onMove = (e: React.MouseEvent) => {
    if (!interactive) return;
    const s = toSvg(e);
    if (drag.current) {
      const dd = ((s.px - drag.current.x) / plotW) * (drag.current.dom[1] - drag.current.dom[0]);
      const span = drag.current.dom[1] - drag.current.dom[0];
      const na = Math.max(0, Math.min(total - span, drag.current.dom[0] - dd));
      setDom([na, na + span]);
      return;
    }
    if (s.px < M.l || s.px > W - M.r || s.py < M.t - 10 || s.py > M.t + plotH + 10) { setHover(null); return; }
    setHover({ d: invX(s.px), px: s.cx, py: s.cy });
  };

  const phaseAtDist = (d: number) => profile.phases.find((p) => d >= p.startDist && d <= p.endDist);
  const nearest: ProfilePoint | null = hover ? pts.reduce((b, p) => (Math.abs(p.distNm - hover.d) < Math.abs(b.distNm - hover.d) ? p : b), pts[0]) : null;

  // ---------- annotation layout ----------
  const BOX_W = 188, BOX_H = 104, GAP = 10;
  const boxes = useMemo(() => {
    if (!annotate) return [];
    const vis = profile.phases.filter((p) => p.endDist > dom[0] && p.startDist < dom[1]);
    const items = vis.map((p) => {
      const mid = (Math.max(p.startDist, dom[0]) + Math.min(p.endDist, dom[1])) / 2;
      const midAlt = altAt(mid);
      const top = midAlt >= maxAlt * 0.4 && p.id !== "takeoff" && p.id !== "landing";
      return { p, mid, midAlt, top, want: x(mid) - BOX_W / 2, bx: 0 };
    });
    for (const band of [true, false]) {
      const b = items.filter((i) => i.top === band).sort((a, c) => a.want - c.want);
      let cursor = M.l - 40;
      for (const i of b) { i.bx = Math.max(i.want, cursor); cursor = i.bx + BOX_W + GAP; }
      let limit = W - 8;
      for (let k = b.length - 1; k >= 0; k--) { b[k].bx = Math.min(b[k].bx, limit - BOX_W); limit = b[k].bx - GAP; }
      for (const i of b) i.bx = Math.max(4, i.bx);
    }
    return items;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, dom, annotate, x]);

  const yTicks: number[] = [];
  for (let v = 0; v <= yMax + 1e-6; v += yStep) yTicks.push(v);
  const xStep = niceStep((dom[1] - dom[0]) * distF, 10);
  const xTicks: number[] = [];
  for (let v = Math.ceil((dom[0] * distF) / xStep) * xStep; v <= dom[1] * distF + 1e-6; v += xStep) xTicks.push(v);
  const clipId = `${svgId ?? "fp"}-plot`;
  const dim = (id: PhaseId) => (selected && selected !== id ? 0.28 : 1);
  const markerEvents = profile.events.filter((e) => e.distNm !== null && e.altFt !== null && e.kind !== "configuration" && e.kind !== "limit" && e.distNm! >= dom[0] && e.distNm! <= dom[1]);

  return (
    <div className="relative select-none">
      {interactive && (
        <div className="absolute right-2 top-2 z-10 flex gap-1 no-print">
          <ChartBtn label="Zoom in" onClick={() => zoom(1 / 1.5)}>＋</ChartBtn>
          <ChartBtn label="Zoom out" onClick={() => zoom(1.5)}>－</ChartBtn>
          <ChartBtn label="Reset zoom" onClick={() => { setDom([0, total]); onSelect?.(null); }}>⟲</ChartBtn>
        </div>
      )}
      <svg
        ref={svgRef}
        id={svgId}
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        role="img"
        aria-label={`Flight profile: ${profile.phases.map((p) => p.name).join(", ")}`}
        style={{ fontFamily: FONT, cursor: drag.current ? "grabbing" : interactive ? "crosshair" : "default", background: "#ffffff" }}
        onMouseMove={onMove}
        onMouseLeave={() => { setHover(null); drag.current = null; }}
        onMouseDown={(e) => { if (interactive && dom[1] - dom[0] < total - 1e-6) drag.current = { x: toSvg(e).px, dom }; }}
        onMouseUp={() => { drag.current = null; }}
        onClick={(e) => {
          if (!interactive || !onSelect) return;
          const s = toSvg(e);
          if (s.px < M.l || s.px > W - M.r || s.py < M.t || s.py > M.t + plotH) return;
          const p = phaseAtDist(invX(s.px));
          if (p) onSelect(selected === p.id ? null : p.id);
        }}
        onDoubleClick={(e) => {
          if (!interactive) return;
          const p = phaseAtDist(invX(toSvg(e).px));
          if (p) { const pad = (p.endDist - p.startDist) * 0.15; setDom([Math.max(0, p.startDist - pad), Math.min(total, p.endDist + pad)]); }
        }}
      >
        <defs>
          <clipPath id={clipId}><rect x={M.l} y={M.t - 30} width={plotW} height={plotH + 30} /></clipPath>
          {profile.phases.map((p) => (
            <clipPath key={p.id} id={`${clipId}-${p.id}`}>
              <rect x={Math.max(M.l, x(p.startDist))} y={0} width={Math.max(0, Math.min(W - M.r, x(p.endDist)) - Math.max(M.l, x(p.startDist)))} height={H} />
            </clipPath>
          ))}
        </defs>

        {/* grid */}
        {yTicks.map((t) => (
          <g key={t}>
            <line x1={M.l} x2={W - M.r} y1={y(t / altF)} y2={y(t / altF)} stroke="#e2e7ee" strokeWidth={1} strokeDasharray={t === 0 ? undefined : "2 4"} />
            <text x={M.l - 10} y={y(t / altF) + 4} fontSize={11} fill={MUTED} textAnchor="end">
              {settings.altitudeUnit === "m" ? `${t.toLocaleString("en-US")} m` : t === 0 ? "0" : `FL${Math.round(t / 100)}`}
            </text>
          </g>
        ))}
        {xTicks.map((t) => (
          <g key={t}>
            <line x1={x(t / distF)} x2={x(t / distF)} y1={M.t + plotH} y2={M.t + plotH + 5} stroke="#cfd6e0" />
            <text x={x(t / distF)} y={M.t + plotH + 18} fontSize={11} fill={MUTED} textAnchor="middle">{Math.round(t).toLocaleString("en-US")}</text>
          </g>
        ))}
        <text x={W - M.r} y={M.t + plotH + 34} fontSize={10} fill={MUTED} textAnchor="end" letterSpacing="1.2">DISTANCE FROM DEPARTURE ({settings.distanceUnit === "km" ? "KM" : "NM"})</text>
        <text x={18} y={M.t + plotH / 2} fontSize={10} fill={MUTED} textAnchor="middle" letterSpacing="1.2" transform={`rotate(-90 18 ${M.t + plotH / 2})`}>ALTITUDE</text>

        {/* phases */}
        <g clipPath={`url(#${clipId})`}>
          {profile.phases.map((p) => (
            <g key={p.id} clipPath={`url(#${clipId}-${p.id})`} opacity={dim(p.id)} style={{ transition: "opacity .2s" }}>
              <path d={areaPath} fill={p.color} fillOpacity={selected === p.id ? 0.3 : 0.15} />
              <path d={linePath} fill="none" stroke={p.color} strokeWidth={selected === p.id ? 4 : 3} strokeLinejoin="round" strokeLinecap="round" />
            </g>
          ))}
          {profile.phases.slice(1).map((p) => (
            <line key={p.id} x1={x(p.startDist)} x2={x(p.startDist)} y1={y(p.startAlt)} y2={y(0)} stroke="#ffffff" strokeWidth={1.5} />
          ))}
          {/* navlog fixes */}
          {pts.filter((p) => p.kind === "fix").map((p) => (
            <circle key={p.key} cx={x(p.distNm)} cy={y(p.altFt)} r={p.ident === "TOC" || p.ident === "TOD" ? 4.5 : 2.4} fill="#ffffff" stroke={NAVY} strokeWidth={p.ident === "TOC" || p.ident === "TOD" ? 2 : 1.2} />
          ))}
          {/* events */}
          {markerEvents.map((e) => (
            <g key={e.id} transform={`translate(${x(e.distNm!)},${y(e.altFt!)})`}>
              <rect x={-4} y={-4} width={8} height={8} transform="rotate(45)" fill={e.kind === "warning" ? "#c53030" : e.kind === "restriction" ? "#ffffff" : NAVY} stroke={NAVY} strokeWidth={1.2} />
            </g>
          ))}
          {pts.filter((p) => p.ident === "TOC" || p.ident === "TOD").map((p) => (
            <text key={p.key + "l"} x={x(p.distNm)} y={y(p.altFt) - 12} fontSize={11} fontWeight={700} fill={NAVY} textAnchor="middle">{p.ident}</text>
          ))}
        </g>

        {/* endpoints */}
        <text x={x(0)} y={M.t + plotH + 48} fontSize={12} fontWeight={700} fill={NAVY} textAnchor="start" opacity={dom[0] === 0 ? 1 : 0}>{pts[0].ident}</text>
        <text x={x(total)} y={M.t + plotH + 48} fontSize={12} fontWeight={700} fill={NAVY} textAnchor="end" opacity={dom[1] >= total - 1e-6 ? 1 : 0}>{pts[pts.length - 1].ident}</text>

        {/* annotation panels */}
        {boxes.map((b) => {
          const refs = annotationRefs(b.p);
          const by = b.top ? 8 : H - BOX_H - 8;
          const ax = Math.max(M.l, Math.min(W - M.r, x(b.mid)));
          const ay = y(b.midAlt);
          const lx = Math.max(b.bx + 12, Math.min(b.bx + BOX_W - 12, ax));
          return (
            <g key={b.p.id} opacity={dim(b.p.id)} style={{ cursor: interactive ? "pointer" : "default", transition: "opacity .2s" }} onClick={(e) => { e.stopPropagation(); onSelect?.(selected === b.p.id ? null : b.p.id); }}>
              <polyline points={`${lx},${b.top ? by + BOX_H : by} ${lx},${b.top ? by + BOX_H + 10 : by - 10} ${ax},${ay}`} fill="none" stroke={b.p.color} strokeWidth={1} strokeDasharray="3 3" />
              <circle cx={ax} cy={ay} r={3} fill={b.p.color} />
              <rect x={b.bx} y={by} width={BOX_W} height={BOX_H} rx={6} fill="#ffffff" stroke={selected === b.p.id ? b.p.color : "#e2e7ee"} strokeWidth={selected === b.p.id ? 2 : 1} />
              <rect x={b.bx} y={by} width={BOX_W} height={24} rx={6} fill={b.p.color} />
              <rect x={b.bx} y={by + 16} width={BOX_W} height={8} fill={b.p.color} />
              <text x={b.bx + 10} y={by + 16} fontSize={10.5} fontWeight={700} fill="#ffffff" letterSpacing="1">{b.p.name.toUpperCase()}</text>
              {refs.map((r, i) => (
                <g key={i}>
                  <circle cx={b.bx + 12} cy={by + 38 + i * 18} r={2.6} fill={DOT[r.rv.status]} />
                  <text x={b.bx + 20} y={by + 42 + i * 18} fontSize={10.5} fill={MUTED}>{SHORT[r.label] ?? r.label.slice(0, 18)}</text>
                  <text x={b.bx + BOX_W - 10} y={by + 42 + i * 18} fontSize={10.5} fontWeight={600} fill={r.rv.status === "UNAVAILABLE" ? "#8a94a6" : NAVY} textAnchor="end" fontStyle={r.rv.status === "ESTIMATED" ? "italic" : undefined}>
                    {truncate(fmtRv(r.rv, settings), 18)}
                  </text>
                </g>
              ))}
            </g>
          );
        })}

        {/* hover */}
        {hover && nearest && (
          <g pointerEvents="none">
            <line x1={x(hover.d)} x2={x(hover.d)} y1={M.t - 6} y2={M.t + plotH} stroke={NAVY} strokeOpacity={0.35} strokeDasharray="3 3" />
            <circle cx={x(hover.d)} cy={y(altAt(hover.d))} r={4} fill={NAVY} />
            <circle cx={x(nearest.distNm)} cy={y(nearest.altFt)} r={6} fill="none" stroke={NAVY} strokeWidth={1.5} />
          </g>
        )}
      </svg>

      {hover && nearest && interactive && (
        <div className="pointer-events-none absolute z-20 w-60 rounded-md border hairline bg-white/97 p-3 text-xs shadow-lg" style={{ left: Math.min(hover.px + 14, (svgRef.current?.clientWidth ?? 800) - 250), top: Math.max(0, hover.py - 70) }}>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="font-mono text-sm font-bold">{nearest.ident}</span>
            <span className="text-muted">{phaseAtDist(hover.d)?.name}</span>
          </div>
          <div className="mb-2 text-[0.68rem] text-muted">Cursor {Math.round(hover.d * distF)} {settings.distanceUnit === "km" ? "km" : "NM"} · {Math.round(altAt(hover.d) * altF).toLocaleString("en-US")} {settings.altitudeUnit} (interpolated). Nearest fix values below:</div>
          <table className="w-full tabular"><tbody>
            {([["Altitude", { value: nearest.altFt, unit: "ft", status: "VERIFIED" } as ReliableValue], ["IAS", nearest.ias], ["Mach", nearest.mach], ["TAS", nearest.tas], ["GS", nearest.gs], ["V/S (segment)", nearest.vs]] as [string, ReliableValue][]).map(([k, rv]) => (
              <tr key={k}><td className="py-0.5 text-muted">{k}</td><td className={cx("py-0.5 text-right font-medium", rv.status === "ESTIMATED" && "italic")}><span className="mr-1 inline-block h-1.5 w-1.5 rounded-full" style={{ background: DOT[rv.status] }} />{fmtRv(rv, settings)}</td></tr>
            ))}
            {nearest.timeSec !== null && <tr><td className="py-0.5 text-muted">Elapsed</td><td className="py-0.5 text-right font-medium">{fmtDuration(nearest.timeSec)}</td></tr>}
          </tbody></table>
        </div>
      )}
      {interactive && <p className="mt-1 text-[0.7rem] text-muted no-print">Click a phase to inspect it · double-click to zoom to it · Ctrl/Shift + scroll to zoom · drag to pan when zoomed.</p>}
    </div>
  );
}

const truncate = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

function ChartBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className="focus-ring h-8 w-8 rounded-md border hairline bg-white text-sm text-navy-800 shadow-sm hover:bg-navy-50">
      {children}
    </button>
  );
}
