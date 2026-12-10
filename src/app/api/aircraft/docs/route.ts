import { NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";
import { randomUUID } from "crypto";
import { DOCS_DIR, mutateDb } from "@/lib/aircraft/repository";
import { checkAdmin } from "@/lib/server/admin";

export const dynamic = "force-dynamic";
const ALLOWED: Record<string, string> = { "application/pdf": ".pdf", "text/plain": ".txt", "image/png": ".png", "image/jpeg": ".jpg" };
const MAX = 15 * 1024 * 1024;

export async function POST(req: Request) {
  const a = checkAdmin(req);
  if (!a.ok) return NextResponse.json({ error: a.error }, { status: a.status });
  const form = await req.formData();
  const file = form.get("file");
  const title = String(form.get("title") ?? "").trim().slice(0, 200);
  const variantId = String(form.get("variantId") ?? "") || undefined;
  const implementationId = String(form.get("implementationId") ?? "") || undefined;
  if (!(file instanceof File)) return NextResponse.json({ error: "No file" }, { status: 400 });
  if (!title) return NextResponse.json({ error: "A document title is required" }, { status: 400 });
  const ext = ALLOWED[file.type];
  if (!ext) return NextResponse.json({ error: "Only PDF, TXT, PNG or JPEG documents are accepted" }, { status: 415 });
  if (file.size > MAX) return NextResponse.json({ error: "Document exceeds 15 MB" }, { status: 413 });
  const buf = Buffer.from(await file.arrayBuffer());
  if (file.type === "application/pdf" && buf.subarray(0, 5).toString() !== "%PDF-") return NextResponse.json({ error: "File is not a valid PDF" }, { status: 415 });
  const id = randomUUID();
  await fs.mkdir(DOCS_DIR, { recursive: true });
  await fs.writeFile(path.join(DOCS_DIR, id + ext), buf);
  const rec = { id, title, fileName: file.name.replace(/[^\w.\- ]/g, "_").slice(0, 120), mime: file.type, size: file.size, uploadedAt: new Date().toISOString(), variantId, implementationId };
  await mutateDb(a.actor, (db) => { db.documents.push(rec); return { result: rec, action: "create", entity: "document", entityId: id, before: null, after: rec }; });
  return NextResponse.json({ ok: true, result: rec });
}
