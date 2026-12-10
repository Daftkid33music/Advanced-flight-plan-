import { NextResponse } from "next/server";
import { z } from "zod";
import { mutateDb } from "@/lib/aircraft/repository";
import { ImplementationSchema, ManufacturerSchema, PerfValueSchema, VariantSchema } from "@/lib/aircraft/validation";
import type { AircraftDatabase, Implementation, PerfValue } from "@/lib/aircraft/types";
import { checkAdmin } from "@/lib/server/admin";

export const dynamic = "force-dynamic";

const Op = z.discriminatedUnion("op", [
  z.object({ op: z.literal("ping") }),
  z.object({ op: z.literal("upsertManufacturer"), data: ManufacturerSchema }),
  z.object({ op: z.literal("upsertVariant"), data: VariantSchema }),
  z.object({ op: z.literal("upsertImplementation"), data: ImplementationSchema }),
  z.object({ op: z.literal("deleteImplementation"), id: z.string() }),
  z.object({ op: z.literal("upsertValue"), target: z.enum(["variant", "implementation"]), targetId: z.string(), data: PerfValueSchema }),
  z.object({ op: z.literal("deleteValue"), target: z.enum(["variant", "implementation"]), targetId: z.string(), valueId: z.string() }),
  z.object({ op: z.literal("markVerified"), target: z.enum(["variant", "implementation"]), targetId: z.string(), valueId: z.string(), lastChecked: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), checkedBy: z.string().max(80).optional() }),
]);

class Bad extends Error {}
const ownerOf = (db: AircraftDatabase, target: "variant" | "implementation", id: string) => {
  const o = target === "variant" ? db.variants.find((v) => v.id === id) : db.implementations.find((i) => i.id === id);
  if (!o) throw new Bad(`${target} "${id}" not found`);
  return o;
};
const rid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export async function POST(req: Request) {
  const a = checkAdmin(req);
  if (!a.ok) return NextResponse.json({ error: a.error }, { status: a.status });
  let body: unknown;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 }); }
  const parsed = Op.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Validation failed", issues: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) }, { status: 422 });
  const op = parsed.data;
  if (op.op === "ping") return NextResponse.json({ ok: true, actor: a.actor });
  try {
    const result = await mutateDb<unknown>(a.actor, (db) => {
      switch (op.op) {
        case "upsertManufacturer": {
          const i = db.manufacturers.findIndex((m) => m.id === op.data.id);
          const before = i >= 0 ? db.manufacturers[i] : null;
          if (i >= 0) db.manufacturers[i] = op.data; else db.manufacturers.push(op.data);
          return { result: op.data, action: before ? "update" : "create", entity: "manufacturer", entityId: op.data.id, before, after: op.data };
        }
        case "upsertVariant": {
          if (!db.manufacturers.some((m) => m.id === op.data.manufacturerId)) throw new Bad("Unknown manufacturer");
          const i = db.variants.findIndex((v) => v.id === op.data.id);
          const before = i >= 0 ? db.variants[i] : null;
          const next = { ...op.data, values: before?.values ?? [] };
          if (i >= 0) db.variants[i] = next; else db.variants.push(next);
          return { result: next, action: before ? "update" : "create", entity: "variant", entityId: next.id, before, after: next };
        }
        case "upsertImplementation": {
          if (!db.variants.some((v) => v.id === op.data.variantId)) throw new Bad("Unknown variant");
          const i = db.implementations.findIndex((v) => v.id === op.data.id);
          const before = i >= 0 ? db.implementations[i] : null;
          const next = { ...op.data, simulators: op.data.simulators as Implementation["simulators"], values: before?.values ?? [] };
          if (i >= 0) db.implementations[i] = next; else db.implementations.push(next);
          return { result: next, action: before ? "update" : "create", entity: "implementation", entityId: next.id, before, after: next };
        }
        case "deleteImplementation": {
          const i = db.implementations.findIndex((v) => v.id === op.id);
          if (i < 0) throw new Bad("Not found");
          const [before] = db.implementations.splice(i, 1);
          return { result: null, action: "delete", entity: "implementation", entityId: op.id, before, after: null };
        }
        case "upsertValue": {
          const o = ownerOf(db, op.target, op.targetId);
          const v: PerfValue = { ...op.data, id: op.data.id ?? rid() } as PerfValue;
          const i = o.values.findIndex((x) => x.id === v.id);
          const before = i >= 0 ? o.values[i] : null;
          if (i >= 0) o.values[i] = v; else o.values.push(v);
          return { result: v, action: before ? "update" : "create", entity: `${op.target}.value`, entityId: `${op.targetId}/${v.id}`, before, after: v };
        }
        case "deleteValue": {
          const o = ownerOf(db, op.target, op.targetId);
          const i = o.values.findIndex((x) => x.id === op.valueId);
          if (i < 0) throw new Bad("Value not found");
          const [before] = o.values.splice(i, 1);
          return { result: null, action: "delete", entity: `${op.target}.value`, entityId: `${op.targetId}/${op.valueId}`, before, after: null };
        }
        case "markVerified": {
          const o = ownerOf(db, op.target, op.targetId);
          const v = o.values.find((x) => x.id === op.valueId);
          if (!v) throw new Bad("Value not found");
          const before = { ...v };
          v.status = "verified"; v.lastChecked = op.lastChecked; v.checkedBy = op.checkedBy ?? a.actor;
          return { result: v, action: "verify", entity: `${op.target}.value`, entityId: `${op.targetId}/${v.id}`, before, after: v };
        }
      }
    });
    return NextResponse.json({ ok: true, result });
  } catch (e) {
    if (e instanceof Bad) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
}
