/**
 * Aircraft performance database model.
 *
 * Hierarchy:  Manufacturer → Variant (real aircraft, e.g. "A320-200")
 *                          → Implementation (simulator + add-on, e.g. "Fenix A320, MSFS 2020")
 *
 * Performance values can be attached to a Variant (real-aircraft reference,
 * e.g. from a type-certificate data sheet) or to an Implementation (add-on
 * specific). The engine prefers implementation values and only falls back to
 * variant values WITH AN EXPLICIT WARNING.
 *
 * A value is used by the performance engine only when status === "verified",
 * i.e. an administrator has checked it against the cited document.
 */

export const SIMULATORS = [
  { id: "msfs2024", name: "Microsoft Flight Simulator 2024" },
  { id: "msfs2020", name: "Microsoft Flight Simulator 2020" },
  { id: "xp12", name: "X-Plane 12" },
  { id: "xp11", name: "X-Plane 11" },
  { id: "p3d", name: "Prepar3D" },
  { id: "fsx", name: "FSX / FSX:SE" },
  { id: "geofs", name: "GeoFS" },
  { id: "other", name: "Other simulator" },
] as const;
export type SimulatorId = (typeof SIMULATORS)[number]["id"];

export const CATEGORIES = [
  "Narrow-body jet",
  "Wide-body jet",
  "Regional jet",
  "Turboprop",
  "Business jet",
  "General aviation",
  "Other",
] as const;
export type AircraftCategory = (typeof CATEGORIES)[number];

/** The performance quantities the engine knows how to use. */
export const PERF_KEYS = {
  vmo: { label: "VMO — maximum operating speed", unit: "kt IAS", kind: "number" },
  mmo: { label: "MMO — maximum operating Mach", unit: "Mach", kind: "number" },
  vfe: { label: "VFE — flap/slat extended limit speed", unit: "kt IAS", kind: "number", needsConfig: true },
  vlo_ext: { label: "VLO — gear extension limit", unit: "kt IAS", kind: "number" },
  vlo_ret: { label: "VLO — gear retraction limit", unit: "kt IAS", kind: "number" },
  vle: { label: "VLE — gear extended limit", unit: "kt IAS", kind: "number" },
  max_alt: { label: "Maximum operating altitude", unit: "ft", kind: "number" },
  climb_ias_low: { label: "Recommended climb IAS below FL100", unit: "kt IAS", kind: "number" },
  climb_ias: { label: "Recommended climb IAS", unit: "kt IAS", kind: "number" },
  climb_mach: { label: "Recommended climb Mach", unit: "Mach", kind: "number" },
  cruise_mach: { label: "Recommended cruise Mach", unit: "Mach", kind: "number" },
  descent_mach: { label: "Recommended descent Mach", unit: "Mach", kind: "number" },
  descent_ias: { label: "Recommended descent IAS", unit: "kt IAS", kind: "number" },
  climb_vs: { label: "Climb vertical speed reference", unit: "fpm", kind: "number", needsConfig: true },
  descent_vs: { label: "Descent vertical speed reference", unit: "fpm", kind: "number", needsConfig: true },
  takeoff_config: { label: "Take-off configuration reference", unit: "", kind: "text" },
  flap_retraction: { label: "Flap retraction schedule reference", unit: "", kind: "text" },
  approach_config: { label: "Approach configuration reference", unit: "", kind: "text" },
  landing_config: { label: "Landing configuration reference", unit: "", kind: "text" },
  vref_note: { label: "Approach speed (VREF/VLS/VAPP) reference", unit: "", kind: "text" },
  procedure_note: { label: "Aircraft-specific procedure note", unit: "", kind: "text", needsConfig: true },
} as const;
export type PerfKey = keyof typeof PERF_KEYS;

export interface PerfSource {
  title: string; // e.g. "EASA TCDS EASA.A.064"
  reference?: string; // issue / section / page
  url?: string;
  documentId?: string; // uploaded documentation id
}

export interface PerfValue {
  id: string;
  key: PerfKey;
  value: number | string;
  unit: string;
  /** e.g. "CONF 3", "Flaps 15", "MTOW ≤ 78 t" */
  configuration?: string;
  conditions?: string;
  source: PerfSource;
  status: "verified" | "unverified";
  lastChecked?: string; // ISO date
  checkedBy?: string;
  notes?: string;
}

export interface Manufacturer {
  id: string;
  name: string;
  country?: string;
}

export interface Variant {
  id: string;
  manufacturerId: string;
  family: string;
  name: string;
  icaoType: string | null;
  category: AircraftCategory;
  engines?: string;
  /** Real-aircraft reference values (apply to every implementation only with a warning). */
  values: PerfValue[];
}

export interface Implementation {
  id: string;
  variantId: string;
  developer: string; // "PMDG", "Fenix Simulations", "Default (Asobo)"…
  product: string;
  simulators: SimulatorId[];
  isDefault: boolean; // simulator default aircraft
  notes?: string;
  values: PerfValue[];
}

export interface DocumentRecord {
  id: string;
  title: string;
  fileName: string;
  mime: string;
  size: number;
  uploadedAt: string;
  variantId?: string;
  implementationId?: string;
}

export interface AircraftDatabase {
  schemaVersion: 1;
  updatedAt: string;
  manufacturers: Manufacturer[];
  variants: Variant[];
  implementations: Implementation[];
  documents: DocumentRecord[];
}

export interface AircraftSelection {
  variantId: string;
  implementationId: string | null; // null = "add-on not listed"
  simulator: SimulatorId;
}
