/** Normalised representation of a SimBrief OFP. All numbers are null when absent. */

export interface AirportInfo {
  icao: string | null;
  iata: string | null;
  name: string | null;
  elevationFt: number | null;
  runway: string | null;
  /** True heading of the planned runway, from SimBrief runway-analysis data when present. */
  runwayTrueHeading: number | null;
  lat: number | null;
  lon: number | null;
  metar: string | null;
  taf: string | null;
  transitionAltFt: number | null;
  transitionLevelFt: number | null;
}

export interface NavlogFix {
  index: number;
  ident: string;
  name: string | null;
  type: string | null;
  airway: string | null;
  stage: "CLB" | "CRZ" | "DSC" | null;
  isSidStar: boolean;
  lat: number | null;
  lon: number | null;
  altitudeFt: number | null;
  iasKt: number | null;
  tasKt: number | null;
  mach: number | null;
  gsKt: number | null;
  legDistNm: number | null;
  cumDistNm: number | null;
  legTimeSec: number | null;
  totalTimeSec: number | null;
  oatC: number | null;
  isaDevC: number | null;
  windDir: number | null;
  windSpdKt: number | null;
  fuelOnboard: number | null;
}

export type IssueSeverity = "error" | "warning" | "info";
export interface ParseIssue {
  severity: IssueSeverity;
  field: string;
  message: string;
}

export interface FlightPlan {
  /** Stable id for local storage. */
  id: string;
  importedAt: string;
  importMethod: "file" | "simbrief" | "sample";
  fileName?: string;
  synthetic?: boolean;

  ofpId: string | null;
  airline: string | null;
  flightNumber: string | null;
  callsign: string | null;
  origin: AirportInfo;
  destination: AirportInfo;
  alternate: AirportInfo | null;
  route: string | null;
  routeDistanceNm: number | null;
  airDistanceNm: number | null;
  initialAltitudeFt: number | null;
  stepClimbString: string | null;
  costIndex: string | null;
  climbProfile: string | null;
  cruiseProfile: string | null;
  descentProfile: string | null;
  avgWindComponentKt: number | null;
  avgIsaDevC: number | null;

  aircraft: {
    icao: string | null;
    name: string | null;
    baseType: string | null;
    registration: string | null;
    engines: string | null;
    selcal: string | null;
  };

  units: "kgs" | "lbs" | null;
  fuel: {
    rampFuel: number | null;
    takeoffFuel: number | null;
    landingFuel: number | null;
    tripBurn: number | null;
    reserve: number | null;
    alternateBurn: number | null;
    contingency: number | null;
    extra: number | null;
  };
  weights: {
    payload: number | null;
    paxCount: number | null;
    estZfw: number | null;
    estTow: number | null;
    estLdw: number | null;
    maxZfw: number | null;
    maxTow: number | null;
    maxLdw: number | null;
  };
  times: {
    schedOut: number | null; // unix seconds
    schedOff: number | null;
    schedOn: number | null;
    schedIn: number | null;
    estTimeEnrouteSec: number | null;
    estBlockSec: number | null;
    taxiOutSec: number | null;
    taxiInSec: number | null;
  };

  navlog: NavlogFix[];
  issues: ParseIssue[];
  /** Manual corrections the user made on the confirmation screen. */
  corrections: { field: string; original: string | null; corrected: string; at: string }[];
}
