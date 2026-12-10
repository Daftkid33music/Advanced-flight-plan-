import { NextResponse } from "next/server";
import { readHistory } from "@/lib/aircraft/repository";
import { checkAdmin } from "@/lib/server/admin";

export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  const a = checkAdmin(req);
  if (!a.ok) return NextResponse.json({ error: a.error }, { status: a.status });
  return NextResponse.json(await readHistory());
}
