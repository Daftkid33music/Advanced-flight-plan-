import "server-only";
import { timingSafeEqual } from "crypto";

export type AdminCheck = { ok: true; actor: string } | { ok: false; status: number; error: string };

/** Admin writes require FP_ADMIN_TOKEN to be configured and presented in x-admin-token. */
export function checkAdmin(req: Request): AdminCheck {
  const expected = process.env.FP_ADMIN_TOKEN;
  if (!expected || expected.length < 12)
    return { ok: false, status: 503, error: "Database editing is disabled on this server. Set FP_ADMIN_TOKEN (≥ 12 characters) to enable administrator access." };
  const got = req.headers.get("x-admin-token") ?? "";
  const a = Buffer.from(got), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, status: 401, error: "Invalid administrator token." };
  const actor = (req.headers.get("x-admin-name") ?? "admin").replace(/[^\w .@-]/g, "").slice(0, 60) || "admin";
  return { ok: true, actor };
}
