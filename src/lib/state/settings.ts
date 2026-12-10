import type { SimulatorId } from "../aircraft/types";

export interface Settings {
  altitudeUnit: "ft" | "m";
  speedUnit: "kt" | "kmh";
  vsUnit: "fpm" | "ms";
  distanceUnit: "nm" | "km";
  timeZone: "utc" | "local";
  preferredSimulator: SimulatorId;
  defaultVariantId: string | null;
  defaultImplementationId: string | null;
  simbriefUsername: string;
  simbriefUserId: string;
  pdfPaper: "a4" | "letter";
  pdfIncludePoints: boolean;
  csvSeparator: "," | ";";
}

export const DEFAULT_SETTINGS: Settings = {
  altitudeUnit: "ft",
  speedUnit: "kt",
  vsUnit: "fpm",
  distanceUnit: "nm",
  timeZone: "utc",
  preferredSimulator: "msfs2024",
  defaultVariantId: null,
  defaultImplementationId: null,
  simbriefUsername: "",
  simbriefUserId: "",
  pdfPaper: "a4",
  pdfIncludePoints: true,
  csvSeparator: ",",
};
