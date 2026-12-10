"use client";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { GeneratedProfile } from "../engine/profile";
import { fmtDist, fmtDuration, fmtRv } from "../format";
import { RELIABILITY_DESCRIPTIONS, type ReliableValue } from "../reliability";
import type { FlightPlan } from "../simbrief/types";
import type { Settings } from "../state/settings";

const DISCLAIMER = "For flight simulation use only. Not for real-world flight planning, navigation or aircraft operation.";

export function fileStem(plan: FlightPlan) {
  return `flight-profile_${plan.origin.icao ?? "DEP"}-${plan.destination.icao ?? "ARR"}_${new Date().toISOString().slice(0, 10)}`.replace(/[^\w.-]/g, "_");
}

export function download(name: string, data: BlobPart, mime: string) {
  const url = URL.createObjectURL(new Blob([data], { type: mime }));
  const a = document.createElement("a");
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// ---------------- CSV ----------------
const csvCell = (v: string, sep: string) => {
  // neutralise spreadsheet formula injection, quote when needed
  let s = /^[=+\-@\t\r]/.test(v) && !/^-?\d/.test(v) ? `'${v}` : v;
  if (s.includes(sep) || s.includes('"') || s.includes("\n")) s = `"${s.replace(/"/g, '""')}"`;
  return s;
};
const rawVal = (rv: ReliableValue) => (rv.status === "UNAVAILABLE" ? "" : rv.valueMax !== undefined ? `${rv.value}-${rv.valueMax}` : String(rv.value ?? ""));

export function toCsv(p: GeneratedProfile, s: Settings): string {
  const sep = s.csvSeparator;
  const head = ["row_type", "phase", "label", "distance_nm", "elapsed_s",
    "altitude", "altitude_unit", "altitude_status",
    "ias", "ias_unit", "ias_status", "mach", "mach_status", "tas", "tas_unit", "tas_status",
    "groundspeed", "gs_status", "vertical_speed", "vs_unit", "vs_status", "configuration", "configuration_status", "events"];
  const lines = [head.join(sep)];
  for (const r of p.rows) {
    lines.push([
      r.type, r.phaseId, r.label, r.distNm.toFixed(1), r.timeSec === null ? "" : String(Math.round(r.timeSec)),
      rawVal(r.altitude), r.altitude.unit ?? "", r.altitude.status,
      rawVal(r.ias), r.ias.unit ?? "", r.ias.status, rawVal(r.mach), r.mach.status, rawVal(r.tas), r.tas.unit ?? "", r.tas.status,
      rawVal(r.gs), r.gs.status, rawVal(r.vs), r.vs.unit ?? "", r.vs.status, r.configuration, r.configurationStatus, r.events.join(" | "),
    ].map((c) => csvCell(String(c), sep)).join(sep));
  }
  lines.push("");
  lines.push(csvCell(`# ${DISCLAIMER} Values are in base units (ft, kt, fpm). Generated ${p.generatedAt} by FLIGHT PROFILE engine ${p.engineVersion}.`, sep));
  return "﻿" + lines.join("\r\n");
}

// ---------------- JSON ----------------
export function toJson(p: GeneratedProfile, plan: FlightPlan): string {
  return JSON.stringify({
    format: "flight-profile/1",
    disclaimer: DISCLAIMER,
    reliabilityLevels: RELIABILITY_DESCRIPTIONS,
    flightPlan: { ...plan, navlog: plan.navlog },
    profile: p,
  }, null, 2);
}

// ---------------- PDF ----------------
/** jsPDF's built-in fonts are Latin-1 only. */
const pdfText = (s: string) =>
  s.replace(/→/g, "->").replace(/[–—−]/g, "-").replace(/·/g, "|").replace(/≤/g, "<=").replace(/≥/g, ">=").replace(/≈/g, "~")
    .replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/…/g, "...").replace(/Δ/g, "delta ").replace(/÷/g, "/").replace(/ⓡ/g, "(r)")
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, "?");

async function svgToPng(svg: SVGSVGElement, scale = 2): Promise<{ data: string; w: number; h: number }> {
  const vb = svg.viewBox.baseVal;
  const xml = new XMLSerializer().serializeToString(svg);
  const img = new Image();
  const url = URL.createObjectURL(new Blob([xml], { type: "image/svg+xml;charset=utf-8" }));
  await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error("Chart rendering failed")); img.src = url; });
  const c = document.createElement("canvas");
  c.width = vb.width * scale; c.height = vb.height * scale;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(url);
  return { data: c.toDataURL("image/jpeg", 0.9), w: vb.width, h: vb.height };
}

const NAVY: [number, number, number] = [11, 31, 58];
const STATUS_COLOR: Record<string, [number, number, number]> = { VERIFIED: [29, 138, 78], ESTIMATED: [183, 121, 31], UNAVAILABLE: [138, 148, 166] };

export async function toPdf(p: GeneratedProfile, plan: FlightPlan, s: Settings, chart: SVGSVGElement | null): Promise<Blob> {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: s.pdfPaper });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const m = 12;
  const f = (rv: ReliableValue) => pdfText(fmtRv(rv, s));
  const st = (rv: ReliableValue) => rv.status[0];
  const title = pdfText(`${plan.airline ?? ""}${plan.flightNumber ?? ""} ${plan.origin.icao ?? "????"} -> ${plan.destination.icao ?? "????"}`.trim());

  const header = (sub: string) => {
    doc.setFillColor(...NAVY); doc.rect(0, 0, W, 14, "F");
    doc.setTextColor(255); doc.setFont("helvetica", "bold"); doc.setFontSize(10.5);
    doc.text("FLIGHT PROFILE", m, 9);
    doc.setFont("helvetica", "normal"); doc.setFontSize(7.5);
    doc.text("SIMBRIEF FLIGHT PLAN ANALYZER", m + 33, 9);
    doc.text(pdfText(`${title} | ${sub}`), W - m, 9, { align: "right" });
    doc.setTextColor(...NAVY);
  };
  const section = (t: string, y: number) => {
    doc.setFont("helvetica", "bold"); doc.setFontSize(11); doc.setTextColor(...NAVY); doc.text(pdfText(t), m, y);
    doc.setDrawColor(207, 214, 224); doc.line(m, y + 1.5, W - m, y + 1.5);
    return y + 6;
  };
  const tableOpts = {
    margin: { left: m, right: m, top: 20 },
    styles: { font: "helvetica", fontSize: 7.4, cellPadding: 1.4, textColor: NAVY, lineColor: [226, 231, 238] as [number, number, number], lineWidth: 0.1 },
    headStyles: { fillColor: [230, 237, 247] as [number, number, number], textColor: NAVY, fontStyle: "bold" as const },
    alternateRowStyles: { fillColor: [248, 250, 252] as [number, number, number] },
    didDrawPage: () => header("Flight profile"),
  };
  const lastY = () => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

  // ---- page 1: summary ----
  header("Flight summary");
  doc.setFont("helvetica", "bold"); doc.setFontSize(20); doc.text(title, m, 28);
  doc.setFont("helvetica", "normal"); doc.setFontSize(9); doc.setTextColor(95, 111, 134);
  doc.text(pdfText(`${p.aircraftLabel} | ${p.simulator} | generated ${new Date(p.generatedAt).toUTCString()}`), m, 34);
  doc.setFillColor(254, 243, 199); doc.rect(m, 38, W - 2 * m, 8, "F");
  doc.setTextColor(120, 53, 15); doc.setFont("helvetica", "bold"); doc.setFontSize(8.5);
  doc.text(pdfText(DISCLAIMER + (plan.synthetic ? "  SYNTHETIC TEST DATA - not a real OFP." : "")), m + 3, 43.2);
  doc.setTextColor(...NAVY);
  autoTable(doc, {
    ...tableOpts, startY: 50, tableWidth: (W - 2 * m) / 2 - 4,
    head: [["Flight summary (SimBrief OFP)", "Value", "Status"]],
    body: p.summary.map((r) => [pdfText(r.label), f(r.rv), st(r.rv)]).concat([
      ["Departure runway / elevation", pdfText(`${plan.origin.runway ?? "-"} / ${plan.origin.elevationFt ?? "-"} ft`), "V"],
      ["Arrival runway / elevation", pdfText(`${plan.destination.runway ?? "-"} / ${plan.destination.elevationFt ?? "-"} ft`), "V"],
      ["Est. TOW / LDW", pdfText(`${plan.weights.estTow ?? "-"} / ${plan.weights.estLdw ?? "-"} ${plan.units ?? ""}`), "V"],
      ["Climb / cruise / descent", pdfText(`${plan.climbProfile ?? "-"} / ${plan.cruiseProfile ?? "-"} / ${plan.descentProfile ?? "-"}`), "V"],
    ]),
  });
  const leftEnd = lastY();
  autoTable(doc, {
    ...tableOpts, startY: 50, margin: { ...tableOpts.margin, left: W / 2 + 2 },
    head: [["Aircraft & operating limits", "Value", "Status"]],
    body: [["Aircraft profile", pdfText(p.aircraftLabel), "-"], ["Simulator", pdfText(p.simulator), "-"], ...p.limits.map((r) => [pdfText(r.label), f(r.rv), st(r.rv)])],
  });
  let y = Math.max(leftEnd, lastY()) + 6;
  if (plan.route) {
    y = section("Route", y);
    doc.setFont("courier", "normal"); doc.setFontSize(7.5);
    const lines = doc.splitTextToSize(pdfText(plan.route), W - 2 * m);
    doc.text(lines.slice(0, 6), m, y); y += Math.min(lines.length, 6) * 3.4 + 3;
  }
  if (plan.corrections.length) {
    y = section("Manual corrections (original values preserved)", y);
    doc.setFont("helvetica", "normal"); doc.setFontSize(8);
    for (const c of plan.corrections) { doc.text(pdfText(`${c.field}: ${c.original ?? "(empty)"} -> ${c.corrected}`), m, y); y += 4; }
  }

  // ---- page 2: chart ----
  if (chart) {
    doc.addPage(); header("Graphical flight profile");
    const img = await svgToPng(chart);
    const maxW = W - 2 * m, maxH = H - 34;
    const k = Math.min(maxW / img.w, maxH / img.h);
    doc.addImage(img.data, "JPEG", (W - img.w * k) / 2, 19, img.w * k, img.h * k);
    doc.setFontSize(7); doc.setTextColor(95, 111, 134);
    doc.text(pdfText("Dots: green = VERIFIED, amber = ESTIMATED, grey = UNAVAILABLE. Profile drawn from SimBrief navlog altitudes, linearly interpolated between fixes."), m, H - 8);
    doc.setTextColor(...NAVY);
  }

  // ---- progression ----
  doc.addPage(); header("Flight progression");
  y = section("Flight progression", 22);
  autoTable(doc, {
    ...tableOpts, startY: y,
    head: [["Phase / point", "Dist", "Altitude", "IAS", "Mach", "TAS", "GS", "V/S", "Configuration", "Events"]],
    body: p.rows.map((r) => [pdfText(r.label), pdfText(fmtDist(r.distNm, s)), f(r.altitude), f(r.ias), f(r.mach), f(r.tas), f(r.gs), f(r.vs), pdfText(r.configuration), pdfText(r.events.join("; "))]),
    columnStyles: { 0: { fontStyle: "bold", cellWidth: 30 }, 8: { cellWidth: 48 }, 9: { cellWidth: 62 } },
    didParseCell: (d) => {
      if (d.section !== "body" || d.column.index < 2 || d.column.index > 7) return;
      const r = p.rows[d.row.index];
      const rv = [r.altitude, r.ias, r.mach, r.tas, r.gs, r.vs][d.column.index - 2];
      d.cell.styles.textColor = rv.status === "VERIFIED" ? NAVY : STATUS_COLOR[rv.status];
      if (rv.status === "ESTIMATED") d.cell.styles.fontStyle = "italic";
    },
  });

  // ---- speed & altitude references per phase ----
  y = section("Speed and altitude references by phase", lastY() + 8);
  autoTable(doc, {
    ...tableOpts, startY: y,
    head: [["Phase", "Reference", "Value", "Status", "Source / method"]],
    body: p.phases.flatMap((ph) => [...ph.refs, ...ph.configuration].map((r, i) => [i === 0 ? pdfText(ph.name) : "", pdfText(r.label), f(r.rv), r.rv.status, pdfText(r.rv.source ? `${r.rv.source.title}${r.rv.source.reference ? " - " + r.rv.source.reference : ""}` : r.rv.method ?? (r.rv.limitations ?? []).join(" "))])),
    columnStyles: { 0: { fontStyle: "bold", cellWidth: 28 }, 1: { cellWidth: 50 }, 2: { cellWidth: 34 }, 3: { cellWidth: 22 } },
    didParseCell: (d) => { if (d.section === "body" && d.column.index === 3) d.cell.styles.textColor = STATUS_COLOR[String(d.cell.raw)] ?? NAVY; },
  });

  // ---- events ----
  y = section("Flight events and configuration references", lastY() + 8);
  autoTable(doc, {
    ...tableOpts, startY: y,
    head: [["Phase", "Event", "Detail", "Distance", "Altitude", "Aircraft-specific"]],
    body: p.events.map((e) => [pdfText(p.phases.find((x) => x.id === e.phaseId)?.name ?? e.phaseId), pdfText(e.title), pdfText(e.detail), e.distNm !== null ? pdfText(fmtDist(e.distNm, s)) : "-", e.altFt !== null ? `${Math.round(e.altFt).toLocaleString("en-US")} ft` : "-", e.aircraftSpecific ? "yes (database)" : "no"]),
    columnStyles: { 2: { cellWidth: 110 } },
  });

  // ---- timeline ----
  y = section("Flight timeline", lastY() + 8);
  autoTable(doc, {
    ...tableOpts, startY: y,
    head: [["Event", "Clock", "Elapsed", "Distance", "Altitude", "Status"]],
    body: p.timeline.map((t) => [pdfText(t.label), f(t.clockUtc), t.elapsed.status === "UNAVAILABLE" ? "-" : fmtDuration(t.elapsed.value as number), t.distNm !== null ? pdfText(fmtDist(t.distNm, s)) : "-", t.altFt !== null ? `${Math.round(t.altFt).toLocaleString("en-US")} ft` : "-", t.clockUtc.status]),
  });

  if (s.pdfIncludePoints) {
    y = section("Navigation log points used", lastY() + 8);
    autoTable(doc, {
      ...tableOpts, startY: y,
      head: [["Fix", "Dist", "Altitude", "IAS", "Mach", "TAS", "GS", "V/S (seg)", "Elapsed"]],
      body: p.points.map((pt) => [pdfText(pt.ident), pdfText(fmtDist(pt.distNm, s)), `${Math.round(pt.altFt).toLocaleString("en-US")} ft`, f(pt.ias), f(pt.mach), f(pt.tas), f(pt.gs), f(pt.vs), pt.timeSec !== null ? fmtDuration(pt.timeSec) : "-"]),
    });
  }

  // ---- reliability, sources, limitations ----
  doc.addPage(); header("Data reliability & sources");
  y = section("Data reliability levels", 22);
  autoTable(doc, { ...tableOpts, startY: y, head: [["Level", "Meaning"]], body: Object.entries(RELIABILITY_DESCRIPTIONS).map(([k, v]) => [k, pdfText(v)]), columnStyles: { 0: { fontStyle: "bold", cellWidth: 30 } } });
  y = section("Sources", lastY() + 8);
  autoTable(doc, { ...tableOpts, startY: y, head: [["Source", "Reference", "Last checked"]], body: p.sources.map((x) => [pdfText(x.title), pdfText([x.reference, x.url].filter(Boolean).join(" ")), x.lastChecked ?? "-"]) });
  y = section("Calculation methods", lastY() + 8);
  autoTable(doc, { ...tableOpts, startY: y, body: p.methods.map((x) => [pdfText(x)]) });
  y = section("Phase segmentation conventions", lastY() + 8);
  autoTable(doc, { ...tableOpts, startY: y, body: p.phases.map((x) => [pdfText(x.name), pdfText(x.rule)]), columnStyles: { 0: { fontStyle: "bold", cellWidth: 34 } } });
  y = section("Warnings and limitations", lastY() + 8);
  autoTable(doc, { ...tableOpts, startY: y, body: [...p.warnings, "IAS is treated as CAS: instrument and position errors are not modelled.", "Take-off and approach speeds are never computed by FLIGHT PROFILE; use the aircraft add-on's own performance tools.", DISCLAIMER].map((w) => [pdfText(w)]) });

  // ---- footers ----
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setFontSize(7); doc.setTextColor(95, 111, 134); doc.setFont("helvetica", "normal");
    doc.text(pdfText(DISCLAIMER), m, H - 4);
    doc.text(`Page ${i} / ${n}`, W - m, H - 4, { align: "right" });
  }
  return doc.output("blob");
}
