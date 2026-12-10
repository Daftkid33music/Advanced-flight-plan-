/**
 * Initial database content.
 *
 * This seed intentionally contains IDENTITY data only (manufacturers, variants,
 * ICAO type designators and simulator add-on products). It contains NO
 * performance values: none could be checked against primary documentation
 * when this seed was built, and FLIGHT PROFILE never ships unverified numbers.
 * Values are added through the Aircraft Database editor, each with a source.
 */
import type { AircraftCategory, AircraftDatabase, Implementation, SimulatorId, Variant } from "./types";

const M = (id: string, name: string, country?: string) => ({ id, name, country });

const manufacturers = [
  M("airbus", "Airbus", "EU"),
  M("boeing", "Boeing", "US"),
  M("embraer", "Embraer", "BR"),
  M("atr", "ATR", "FR/IT"),
  M("bombardier", "Bombardier", "CA"),
  M("dhc", "De Havilland Canada", "CA"),
  M("cessna", "Cessna", "US"),
  M("dassault", "Dassault Aviation", "FR"),
  M("mdd", "McDonnell Douglas", "US"),
  M("pilatus", "Pilatus", "CH"),
];

type V = [id: string, mfr: string, family: string, name: string, icao: string, cat: AircraftCategory];
const NB: AircraftCategory = "Narrow-body jet";
const WB: AircraftCategory = "Wide-body jet";
const variantRows: V[] = [
  ["a318", "airbus", "A320 family", "A318", "A318", NB],
  ["a319", "airbus", "A320 family", "A319", "A319", NB],
  ["a319neo", "airbus", "A320 family", "A319neo", "A19N", NB],
  ["a320", "airbus", "A320 family", "A320 (ceo)", "A320", NB],
  ["a320neo", "airbus", "A320 family", "A320neo", "A20N", NB],
  ["a321", "airbus", "A320 family", "A321 (ceo)", "A321", NB],
  ["a321neo", "airbus", "A320 family", "A321neo", "A21N", NB],
  ["a300-600", "airbus", "A300/A310", "A300-600", "A306", WB],
  ["a310", "airbus", "A300/A310", "A310", "A310", WB],
  ["a330-200", "airbus", "A330", "A330-200", "A332", WB],
  ["a330-300", "airbus", "A330", "A330-300", "A333", WB],
  ["a330-900", "airbus", "A330neo", "A330-900", "A339", WB],
  ["a340-300", "airbus", "A340", "A340-300", "A343", WB],
  ["a340-600", "airbus", "A340", "A340-600", "A346", WB],
  ["a350-900", "airbus", "A350", "A350-900", "A359", WB],
  ["a350-1000", "airbus", "A350", "A350-1000", "A35K", WB],
  ["a380-800", "airbus", "A380", "A380-800", "A388", WB],
  ["b737-600", "boeing", "737 Next Generation", "737-600", "B736", NB],
  ["b737-700", "boeing", "737 Next Generation", "737-700", "B737", NB],
  ["b737-800", "boeing", "737 Next Generation", "737-800", "B738", NB],
  ["b737-900", "boeing", "737 Next Generation", "737-900 / 900ER", "B739", NB],
  ["b737-max8", "boeing", "737 MAX", "737 MAX 8", "B38M", NB],
  ["b737-max9", "boeing", "737 MAX", "737 MAX 9", "B39M", NB],
  ["b747-400", "boeing", "747", "747-400", "B744", WB],
  ["b747-8", "boeing", "747", "747-8", "B748", WB],
  ["b757-200", "boeing", "757", "757-200", "B752", NB],
  ["b757-300", "boeing", "757", "757-300", "B753", NB],
  ["b767-300", "boeing", "767", "767-300 / 300ER", "B763", WB],
  ["b777-200er", "boeing", "777", "777-200ER", "B772", WB],
  ["b777-200lr", "boeing", "777", "777-200LR", "B77L", WB],
  ["b777-300er", "boeing", "777", "777-300ER", "B77W", WB],
  ["b777f", "boeing", "777", "777F", "B77L", WB],
  ["b787-8", "boeing", "787", "787-8", "B788", WB],
  ["b787-9", "boeing", "787", "787-9", "B789", WB],
  ["b787-10", "boeing", "787", "787-10", "B78X", WB],
  ["e170", "embraer", "E-Jet", "E170", "E170", "Regional jet"],
  ["e175", "embraer", "E-Jet", "E175", "E175", "Regional jet"],
  ["e190", "embraer", "E-Jet", "E190", "E190", "Regional jet"],
  ["e195", "embraer", "E-Jet", "E195", "E195", "Regional jet"],
  ["atr42-600", "atr", "ATR 42/72", "ATR 42-600", "AT46", "Turboprop"],
  ["atr72-600", "atr", "ATR 42/72", "ATR 72-600", "AT76", "Turboprop"],
  ["crj700", "bombardier", "CRJ", "CRJ700", "CRJ7", "Regional jet"],
  ["crj900", "bombardier", "CRJ", "CRJ900", "CRJ9", "Regional jet"],
  ["cl650", "bombardier", "Challenger", "Challenger 650", "CL60", "Business jet"],
  ["dhc8-400", "dhc", "Dash 8", "Dash 8-400", "DH8D", "Turboprop"],
  ["c172", "cessna", "172 Skyhawk", "172 Skyhawk", "C172", "General aviation"],
  ["c208", "cessna", "208 Caravan", "208B Grand Caravan", "C208", "Turboprop"],
  ["c25c", "cessna", "Citation", "Citation CJ4", "C25C", "Business jet"],
  ["c700", "cessna", "Citation", "Citation Longitude", "C700", "Business jet"],
  ["fa7x", "dassault", "Falcon", "Falcon 7X", "FA7X", "Business jet"],
  ["md82", "mdd", "MD-80", "MD-82", "MD82", NB],
  ["md11", "mdd", "MD-11", "MD-11", "MD11", WB],
  ["pc12", "pilatus", "PC-12", "PC-12", "PC12", "Turboprop"],
  ["pc24", "pilatus", "PC-24", "PC-24", "PC24", "Business jet"],
];

type I = [id: string, variant: string, developer: string, product: string, sims: SimulatorId[], isDefault?: boolean];
const MS: SimulatorId[] = ["msfs2020", "msfs2024"];
const XP: SimulatorId[] = ["xp11", "xp12"];
const implRows: I[] = [
  ["asobo-a320neo", "a320neo", "Default (Asobo)", "Airbus A320neo (default)", MS, true],
  ["fbw-a32nx", "a320neo", "FlyByWire Simulations", "A32NX", MS],
  ["fenix-a320", "a320", "Fenix Simulations", "Fenix A320", MS],
  ["toliss-a319", "a319", "ToLiss", "ToLiss A319", XP],
  ["toliss-a321", "a321", "ToLiss", "ToLiss A321", XP],
  ["toliss-a321neo", "a321neo", "ToLiss", "ToLiss A321 (neo option)", XP],
  ["toliss-a340-600", "a340-600", "ToLiss", "ToLiss A340-600", ["xp12"]],
  ["inibuilds-a310", "a310", "iniBuilds", "iniBuilds A310", MS],
  ["inibuilds-a300", "a300-600", "iniBuilds", "iniBuilds A300-600", MS],
  ["inibuilds-a350-900", "a350-900", "iniBuilds", "iniBuilds A350", MS],
  ["fbw-a380x", "a380-800", "FlyByWire Simulations", "A380X", MS],
  ["pmdg-737-700", "b737-700", "PMDG", "PMDG 737-700", MS],
  ["pmdg-737-800", "b737-800", "PMDG", "PMDG 737-800", MS],
  ["pmdg-737-900", "b737-900", "PMDG", "PMDG 737-900", MS],
  ["pmdg-ngxu-800", "b737-800", "PMDG", "PMDG 737NGXu -800", ["p3d"]],
  ["zibo-738", "b737-800", "Zibo (community mod)", "Zibo Mod 737-800", XP],
  ["laminar-738", "b737-800", "Default (Laminar Research)", "Boeing 737-800 (default)", XP, true],
  ["pmdg-744-p3d", "b747-400", "PMDG", "PMDG 747-400 (Queen of the Skies II)", ["p3d"]],
  ["asobo-748", "b747-8", "Default (Asobo)", "Boeing 747-8 Intercontinental (default)", MS, true],
  ["pmdg-748-p3d", "b747-8", "PMDG", "PMDG 747-8 (Queen of the Skies II)", ["p3d"]],
  ["ff-757", "b757-200", "FlightFactor", "FlightFactor 757", XP],
  ["ff-767", "b767-300", "FlightFactor", "FlightFactor 767", XP],
  ["pmdg-77w", "b777-300er", "PMDG", "PMDG 777-300ER", MS],
  ["pmdg-77l", "b777-200lr", "PMDG", "PMDG 777-200LR", MS],
  ["ff-777v2", "b777-200er", "FlightFactor", "FlightFactor 777v2", ["xp12"]],
  ["asobo-787-10", "b787-10", "Default (Asobo)", "Boeing 787-10 (default)", MS, true],
  ["xcrafts-e175", "e175", "X-Crafts", "X-Crafts E175", XP],
  ["xcrafts-e195", "e195", "X-Crafts", "X-Crafts E195", XP],
  ["default-atr72", "atr72-600", "Default (MSFS)", "ATR 72-600 (default)", MS, true],
  ["aerosoft-crj700", "crj700", "Aerosoft", "Aerosoft CRJ 550/700", MS],
  ["aerosoft-crj900", "crj900", "Aerosoft", "Aerosoft CRJ 900/1000", MS],
  ["default-c172-msfs", "c172", "Default (Asobo)", "Cessna 172 Skyhawk (default)", MS, true],
  ["default-c172-xp", "c172", "Default (Laminar Research)", "Cessna 172 SP (default)", XP, true],
  ["wt-cj4", "c25c", "Working Title (default)", "Citation CJ4 (default)", MS, true],
  ["default-c700", "c700", "Default (Asobo)", "Citation Longitude (default)", MS, true],
];

export function buildSeedDatabase(): AircraftDatabase {
  const variants: Variant[] = variantRows.map(([id, manufacturerId, family, name, icaoType, category]) => ({
    id,
    manufacturerId,
    family,
    name,
    icaoType,
    category,
    values: [],
  }));
  const implementations: Implementation[] = implRows.map(([id, variantId, developer, product, simulators, isDefault]) => ({
    id,
    variantId,
    developer,
    product,
    simulators,
    isDefault: !!isDefault,
    values: [],
  }));
  return {
    schemaVersion: 1,
    updatedAt: new Date(0).toISOString(),
    manufacturers,
    variants,
    implementations,
    documents: [],
  };
}
