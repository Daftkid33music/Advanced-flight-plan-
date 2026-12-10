import { promises as fs } from "fs";
import path from "path";
import { DOCS_DIR, readDb } from "@/lib/aircraft/repository";

export const dynamic = "force-dynamic";
const EXT: Record<string, string> = { "application/pdf": ".pdf", "text/plain": ".txt", "image/png": ".png", "image/jpeg": ".jpg" };

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response("Not found", { status: 404 });
  const rec = (await readDb()).documents.find((d) => d.id === id);
  if (!rec) return new Response("Not found", { status: 404 });
  const data = await fs.readFile(path.join(DOCS_DIR, id + EXT[rec.mime]));
  return new Response(new Uint8Array(data), {
    headers: { "Content-Type": rec.mime, "Content-Disposition": `attachment; filename="${rec.fileName}"`, "X-Content-Type-Options": "nosniff" },
  });
}
