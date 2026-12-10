/**
 * Server-side proxy for SimBrief's public "fetch latest OFP" endpoint
 * (https://www.simbrief.com/api/xml.fetcher.php). Fetching the latest OFP of a
 * user requires only their SimBrief username or numeric user/pilot ID; no API
 * key is involved. Proxying keeps the request same-origin for the browser and
 * lets us validate inputs and cap the response size.
 */
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
const ENDPOINT = "https://www.simbrief.com/api/xml.fetcher.php";
const MAX_BYTES = 10 * 1024 * 1024;

export async function GET(req: Request) {
  const u = new URL(req.url);
  const username = u.searchParams.get("username")?.trim() ?? "";
  const userid = u.searchParams.get("userid")?.trim() ?? "";
  const qs = new URLSearchParams({ json: "1" });
  if (userid) {
    if (!/^\d{1,12}$/.test(userid)) return NextResponse.json({ error: "The SimBrief user/pilot ID must be numeric." }, { status: 400 });
    qs.set("userid", userid);
  } else if (username) {
    if (!/^[A-Za-z0-9_.\- ]{1,64}$/.test(username)) return NextResponse.json({ error: "Invalid SimBrief username." }, { status: 400 });
    qs.set("username", username);
  } else return NextResponse.json({ error: "Provide a SimBrief username or user ID." }, { status: 400 });

  let res: Response;
  try {
    res = await fetch(`${ENDPOINT}?${qs}`, { signal: AbortSignal.timeout(20000), cache: "no-store", headers: { Accept: "application/json" } });
  } catch (e) {
    const timeout = (e as Error).name === "TimeoutError";
    return NextResponse.json({ error: timeout ? "SimBrief did not respond within 20 seconds." : "Could not reach SimBrief from this server." }, { status: 502 });
  }
  const text = await res.text();
  if (text.length > MAX_BYTES) return NextResponse.json({ error: "SimBrief response exceeds 10 MB." }, { status: 502 });
  let data: unknown;
  try { data = JSON.parse(text); } catch {
    return NextResponse.json({ error: `SimBrief returned a non-JSON response (HTTP ${res.status}).` }, { status: 502 });
  }
  const status = (data as { fetch?: { status?: unknown } })?.fetch?.status;
  if (typeof status === "string" && status.toLowerCase() !== "success")
    return NextResponse.json({ error: `SimBrief: ${status}` }, { status: res.status >= 400 ? res.status : 404 });
  if (!res.ok) return NextResponse.json({ error: `SimBrief returned HTTP ${res.status}.` }, { status: 502 });
  return NextResponse.json({ ofp: data });
}
