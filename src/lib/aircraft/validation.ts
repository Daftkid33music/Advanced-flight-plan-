import { z } from "zod";
import { CATEGORIES, PERF_KEYS, SIMULATORS } from "./types";

const id = z.string().trim().min(1).max(64).regex(/^[a-z0-9][a-z0-9-_.]*$/, "lowercase letters, digits, - _ . only");
const text = (max = 200) => z.string().trim().max(max);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD");
const url = z.string().trim().max(500).url().refine((u) => /^https?:\/\//i.test(u), "http(s) only");

export const PerfValueSchema = z
  .object({
    id: id.optional(),
    key: z.enum(Object.keys(PERF_KEYS) as [keyof typeof PERF_KEYS, ...(keyof typeof PERF_KEYS)[]]),
    value: z.union([z.number().finite(), text(1000).min(1)]),
    unit: text(20),
    configuration: text(80).optional(),
    conditions: text(300).optional(),
    source: z.object({
      title: text(200).min(3, "a source title is required"),
      reference: text(200).optional(),
      url: url.optional().or(z.literal("").transform(() => undefined)),
      documentId: text(64).optional(),
    }),
    status: z.enum(["verified", "unverified"]),
    lastChecked: isoDate.optional(),
    checkedBy: text(80).optional(),
    notes: text(1000).optional(),
  })
  .superRefine((v, ctx) => {
    const def = PERF_KEYS[v.key];
    if (def.kind === "number" && typeof v.value !== "number")
      ctx.addIssue({ code: "custom", path: ["value"], message: `${def.label} must be a number` });
    if (def.kind === "text" && typeof v.value !== "string")
      ctx.addIssue({ code: "custom", path: ["value"], message: `${def.label} must be text` });
    if ("needsConfig" in def && def.needsConfig && v.key === "vfe" && !v.configuration)
      ctx.addIssue({ code: "custom", path: ["configuration"], message: "VFE requires a flap/slat configuration" });
    if (v.status === "verified" && !v.lastChecked)
      ctx.addIssue({ code: "custom", path: ["lastChecked"], message: "a verified value needs the date it was checked" });
    if (v.key === "mmo" && typeof v.value === "number" && (v.value <= 0 || v.value >= 3))
      ctx.addIssue({ code: "custom", path: ["value"], message: "Mach must be between 0 and 3" });
  });

export const ManufacturerSchema = z.object({ id, name: text(80).min(1), country: text(40).optional() });

export const VariantSchema = z.object({
  id,
  manufacturerId: id,
  family: text(80).min(1),
  name: text(80).min(1),
  icaoType: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,4}$/).nullable(),
  category: z.enum(CATEGORIES),
  engines: text(120).optional(),
});

export const ImplementationSchema = z.object({
  id,
  variantId: id,
  developer: text(80).min(1),
  product: text(120).min(1),
  simulators: z.array(z.enum(SIMULATORS.map((s) => s.id) as [string, ...string[]])).min(1),
  isDefault: z.boolean(),
  notes: text(1000).optional(),
});
