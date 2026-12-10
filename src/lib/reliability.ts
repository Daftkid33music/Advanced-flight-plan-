/**
 * Data reliability model.
 *
 * Every value FLIGHT PROFILE displays is wrapped in a ReliableValue so that its
 * origin can always be traced. There are exactly three statuses:
 *
 *  - VERIFIED    : taken directly from a cited, applicable source (the imported
 *                  SimBrief OFP, or an aircraft-database record that an
 *                  administrator has marked as checked against its document).
 *  - ESTIMATED   : calculated from VERIFIED inputs with a documented method
 *                  (e.g. ISA compressible-flow conversion, Δaltitude / Δtime).
 *  - UNAVAILABLE : there is not enough reliable information. No value is shown.
 */

export type Reliability = "VERIFIED" | "ESTIMATED" | "UNAVAILABLE";

export interface SourceRef {
  /** Short source title, e.g. "SimBrief OFP" or a document title. */
  title: string;
  /** Field path, document section, page, etc. */
  reference?: string;
  url?: string;
  /** ISO date the source was last checked (database records only). */
  lastChecked?: string;
}

export interface ReliableValue {
  value: number | string | null;
  /** Upper bound when the value is a range (value = lower bound). */
  valueMax?: number;
  unit?: string;
  status: Reliability;
  source?: SourceRef;
  /** For ESTIMATED values: how the value was computed. */
  method?: string;
  /** Inputs used by the calculation (human readable). */
  inputs?: string[];
  /** Aircraft variant / implementation the value applies to. */
  appliesTo?: string;
  /** Applicable configuration / conditions (weight, flap setting…). */
  conditions?: string;
  /** Known limitations of the value. */
  limitations?: string[];
}

export const verified = (
  value: number | string,
  unit: string | undefined,
  source: SourceRef,
  extra: Partial<ReliableValue> = {},
): ReliableValue => ({ value, unit, status: "VERIFIED", source, ...extra });

export const estimated = (
  value: number | string,
  unit: string | undefined,
  method: string,
  inputs: string[],
  extra: Partial<ReliableValue> = {},
): ReliableValue => ({ value, unit, status: "ESTIMATED", method, inputs, ...extra });

export const unavailable = (reason: string, extra: Partial<ReliableValue> = {}): ReliableValue => ({
  value: null,
  status: "UNAVAILABLE",
  limitations: [reason],
  ...extra,
});

export const isKnown = (v: ReliableValue | undefined | null): v is ReliableValue & { value: number | string } =>
  !!v && v.status !== "UNAVAILABLE" && v.value !== null && v.value !== "";

export const num = (v: ReliableValue | undefined | null): number | null =>
  v && typeof v.value === "number" && Number.isFinite(v.value) ? v.value : null;

/** Combine two statuses: the weaker one wins. */
export function weakest(...s: Reliability[]): Reliability {
  if (s.includes("UNAVAILABLE")) return "UNAVAILABLE";
  if (s.includes("ESTIMATED")) return "ESTIMATED";
  return "VERIFIED";
}

export const SIMBRIEF_SOURCE = (ref: string): SourceRef => ({ title: "SimBrief OFP (imported)", reference: ref });

export const RELIABILITY_DESCRIPTIONS: Record<Reliability, string> = {
  VERIFIED: "Taken directly from a cited, applicable source: the imported SimBrief OFP, or an aircraft-database record checked against its document.",
  ESTIMATED: "Calculated from verified inputs with a documented method. Treat as an approximation.",
  UNAVAILABLE: "Not enough reliable information. FLIGHT PROFILE does not invent a value.",
};
