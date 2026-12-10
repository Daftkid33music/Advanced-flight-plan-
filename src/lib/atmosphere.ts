/**
 * International Standard Atmosphere (ICAO Doc 7488) and airspeed conversions.
 *
 * Valid for the troposphere and lower stratosphere (0 – 65,617 ft / 20 km) and
 * subsonic flow. Calibrated airspeed (CAS) is used as the input; FLIGHT PROFILE
 * does NOT model instrument or position error, so IAS is treated as equal to
 * CAS and every converted value is labelled ESTIMATED.
 */

export const FT_TO_M = 0.3048;
export const KT_TO_MS = 0.514444;
const T0 = 288.15; // K, sea-level ISA temperature
const P0 = 101325; // Pa, sea-level ISA pressure
const L = 0.0065; // K/m, tropospheric lapse rate
const R = 287.05287; // J/(kg·K), specific gas constant for dry air
const G = 9.80665; // m/s²
const GAMMA = 1.4;
const H_TROP = 11000; // m
const T_TROP = T0 - L * H_TROP; // 216.65 K
const P_TROP = P0 * Math.pow(T_TROP / T0, G / (L * R)); // ≈ 22632 Pa
/** Speed of sound at ISA sea level, knots. */
export const A0_KT = Math.sqrt(GAMMA * R * T0) / KT_TO_MS; // ≈ 661.48 kt

export const ATMOSPHERE_METHOD =
  "ICAO Standard Atmosphere (Doc 7488) with subsonic compressible-flow relations; IAS assumed equal to CAS (instrument/position error not modelled).";

/** ISA temperature (K) at a pressure altitude in feet. */
export function isaTemperatureK(altFt: number): number {
  const h = altFt * FT_TO_M;
  return h <= H_TROP ? T0 - L * h : T_TROP;
}

/** ISA static pressure (Pa) at a pressure altitude in feet. */
export function isaPressurePa(altFt: number): number {
  const h = altFt * FT_TO_M;
  if (h <= H_TROP) return P0 * Math.pow((T0 - L * h) / T0, G / (L * R));
  return P_TROP * Math.exp((-G / (R * T_TROP)) * (h - H_TROP));
}

/** Speed of sound (kt) at a static air temperature (K). */
export function speedOfSoundKt(tempK: number): number {
  return Math.sqrt(GAMMA * R * tempK) / KT_TO_MS;
}

/** Mach number from CAS (kt) at a pressure altitude (ft). Temperature independent. */
export function casToMach(casKt: number, altFt: number): number {
  const qc = P0 * (Math.pow(1 + 0.2 * Math.pow(casKt / A0_KT, 2), 3.5) - 1);
  const p = isaPressurePa(altFt);
  return Math.sqrt(5 * (Math.pow(qc / p + 1, 2 / 7) - 1));
}

/** CAS (kt) from Mach at a pressure altitude (ft). Temperature independent. */
export function machToCas(mach: number, altFt: number): number {
  const p = isaPressurePa(altFt);
  const qc = p * (Math.pow(1 + 0.2 * mach * mach, 3.5) - 1);
  return A0_KT * Math.sqrt(5 * (Math.pow(qc / P0 + 1, 2 / 7) - 1));
}

/**
 * TAS (kt) from Mach and static air temperature. If oatC is not provided the
 * ISA temperature plus isaDevC (default 0) is used.
 */
export function machToTas(mach: number, altFt: number, oatC?: number | null, isaDevC = 0): number {
  const tK = oatC != null ? oatC + 273.15 : isaTemperatureK(altFt) + isaDevC;
  return mach * speedOfSoundKt(tK);
}

export function tasToMach(tasKt: number, altFt: number, oatC?: number | null, isaDevC = 0): number {
  const tK = oatC != null ? oatC + 273.15 : isaTemperatureK(altFt) + isaDevC;
  return tasKt / speedOfSoundKt(tK);
}

/**
 * Crossover altitude (ft): the pressure altitude where a given CAS equals a
 * given Mach. Above it, a CAS/Mach schedule is Mach-limited. Returns null if
 * no crossover exists in 0–60,000 ft.
 */
export function crossoverAltitudeFt(casKt: number, mach: number): number | null {
  let lo = 0;
  let hi = 60000;
  const f = (h: number) => casToMach(casKt, h) - mach;
  if (f(lo) > 0 || f(hi) < 0) return null;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) < 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** ISA deviation (°C) given an observed OAT at a pressure altitude. */
export function isaDeviationC(oatC: number, altFt: number): number {
  return oatC - (isaTemperatureK(altFt) - 273.15);
}
