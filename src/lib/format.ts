import type { ReliableValue } from "./reliability";
import type { Settings } from "./state/settings";

type U = Pick<Settings, "altitudeUnit" | "speedUnit" | "vsUnit" | "distanceUnit" | "timeZone">;

const n = (v: number, d = 0) => v.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d });

/** Convert a value expressed in a base unit to the user's preferred unit. */
export function convert(value: number, unit: string | undefined, s: U): { v: number; unit: string; digits: number } {
  switch (unit) {
    case "ft":
      return s.altitudeUnit === "m" ? { v: value * 0.3048, unit: "m", digits: 0 } : { v: value, unit: "ft", digits: 0 };
    case "kt":
      return s.speedUnit === "kmh" ? { v: value * 1.852, unit: "km/h", digits: 0 } : { v: value, unit: "kt", digits: 0 };
    case "fpm":
      return s.vsUnit === "ms" ? { v: value * 0.00508, unit: "m/s", digits: 1 } : { v: value, unit: "fpm", digits: 0 };
    case "NM":
      return s.distanceUnit === "km" ? { v: value * 1.852, unit: "km", digits: 0 } : { v: value, unit: "NM", digits: 0 };
    case "M":
      return { v: value, unit: "", digits: 2 };
    default:
      return { v: value, unit: unit ?? "", digits: Number.isInteger(value) ? 0 : 2 };
  }
}

export function fmtClock(unix: number, s: U): string {
  const d = new Date(unix * 1000);
  if (s.timeZone === "local") return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return `${String(d.getUTCHours()).padStart(2, "0")}${String(d.getUTCMinutes()).padStart(2, "0")}Z`;
}

export function fmtDuration(sec: number): string {
  const sign = sec < 0 ? "−" : "";
  const a = Math.abs(Math.round(sec / 60));
  return `${sign}${Math.floor(a / 60)}:${String(a % 60).padStart(2, "0")}`;
}

/** Text for a ReliableValue, in the user's units. "—" when unavailable. */
export function fmtRv(rv: ReliableValue | undefined | null, s: U, opts: { withUnit?: boolean } = {}): string {
  const withUnit = opts.withUnit ?? true;
  if (!rv || rv.status === "UNAVAILABLE" || rv.value === null || rv.value === "") return "—";
  if (typeof rv.value === "string") return rv.value + (withUnit && rv.unit ? ` ${rv.unit}` : "");
  if (rv.unit === "unix") return fmtClock(rv.value, s);
  if (rv.unit === "s") return fmtDuration(rv.value);
  if (rv.unit === "M") {
    const a = `M${rv.value.toFixed(rv.value < 1 && String(rv.value).length > 4 ? 3 : 2).replace(/^0/, "")}`;
    return rv.valueMax !== undefined ? `${a}–${rv.valueMax.toFixed(3).replace(/^0/, "")}` : a;
  }
  const c = convert(rv.value, rv.unit, s);
  let t = n(c.v, c.digits);
  if (rv.valueMax !== undefined) t += `–${n(convert(rv.valueMax, rv.unit, s).v, c.digits)}`;
  if (rv.unit === "fpm" && rv.value > 0 && rv.valueMax === undefined) t = "+" + t;
  return withUnit && c.unit ? `${t} ${c.unit}` : t;
}

export function fmtAlt(ft: number, s: U): string {
  const c = convert(ft, "ft", s);
  return `${n(c.v)} ${c.unit}`;
}
export function fmtDist(nm: number, s: U): string {
  const c = convert(nm, "NM", s);
  return `${n(c.v)} ${c.unit}`;
}
