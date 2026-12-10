"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { AircraftDatabase, AircraftSelection } from "../aircraft/types";
import type { FlightPlan } from "../simbrief/types";
import { DEFAULT_SETTINGS, type Settings } from "./settings";

export interface RecentPlan {
  id: string;
  label: string;
  importedAt: string;
  plan: FlightPlan;
}

interface Store {
  ready: boolean;
  plan: FlightPlan | null;
  setPlan: (p: FlightPlan | null) => void;
  confirmed: boolean;
  setConfirmed: (b: boolean) => void;
  selection: AircraftSelection | null;
  setSelection: (s: AircraftSelection | null) => void;
  settings: Settings;
  updateSettings: (s: Partial<Settings>) => void;
  recent: RecentPlan[];
  removeRecent: (id: string) => void;
  clearRecent: () => void;
  db: AircraftDatabase | null;
  dbError: string | null;
  reloadDb: () => Promise<void>;
}

const Ctx = createContext<Store | null>(null);
const K = { plan: "fp.plan", confirmed: "fp.confirmed", sel: "fp.selection", settings: "fp.settings", recent: "fp.recent" };

function load<T>(k: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(k);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function save(k: string, v: unknown) {
  try {
    if (v === null || v === undefined) localStorage.removeItem(k);
    else localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* storage full or blocked: state remains in memory */
  }
}

export const planLabel = (p: FlightPlan) =>
  `${p.airline ?? ""}${p.flightNumber ?? ""} ${p.origin.icao ?? "????"} → ${p.destination.icao ?? "????"}`.trim();

export function AppProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [plan, setPlanState] = useState<FlightPlan | null>(null);
  const [confirmed, setConfirmedState] = useState(false);
  const [selection, setSelectionState] = useState<AircraftSelection | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [recent, setRecent] = useState<RecentPlan[]>([]);
  const [db, setDb] = useState<AircraftDatabase | null>(null);
  const [dbError, setDbError] = useState<string | null>(null);

  useEffect(() => {
    setPlanState(load(K.plan, null));
    setConfirmedState(load(K.confirmed, false));
    setSelectionState(load(K.sel, null));
    setSettings({ ...DEFAULT_SETTINGS, ...load<Partial<Settings>>(K.settings, {}) });
    setRecent(load(K.recent, []));
    setReady(true);
  }, []);

  const reloadDb = useCallback(async () => {
    try {
      const r = await fetch("/api/aircraft", { cache: "no-store" });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      setDb(await r.json());
      setDbError(null);
    } catch (e) {
      setDbError(`Aircraft database could not be loaded (${(e as Error).message}).`);
    }
  }, []);
  useEffect(() => { void reloadDb(); }, [reloadDb]);

  const setPlan = useCallback((p: FlightPlan | null) => {
    setPlanState(p);
    save(K.plan, p);
    setConfirmedState(false);
    save(K.confirmed, false);
    if (p) {
      setRecent((prev) => {
        const next = [{ id: p.id, label: planLabel(p), importedAt: p.importedAt, plan: p }, ...prev.filter((r) => r.id !== p.id)].slice(0, 6);
        save(K.recent, next);
        return next;
      });
    }
  }, []);
  const setConfirmed = useCallback((b: boolean) => { setConfirmedState(b); save(K.confirmed, b); }, []);
  const setSelection = useCallback((s: AircraftSelection | null) => { setSelectionState(s); save(K.sel, s); }, []);
  const updateSettings = useCallback((s: Partial<Settings>) => {
    setSettings((prev) => { const next = { ...prev, ...s }; save(K.settings, next); return next; });
  }, []);
  const removeRecent = useCallback((id: string) => {
    setRecent((prev) => { const next = prev.filter((r) => r.id !== id); save(K.recent, next); return next; });
  }, []);
  const clearRecent = useCallback(() => { setRecent([]); save(K.recent, []); }, []);

  const value = useMemo(
    () => ({ ready, plan, setPlan, confirmed, setConfirmed, selection, setSelection, settings, updateSettings, recent, removeRecent, clearRecent, db, dbError, reloadDb }),
    [ready, plan, setPlan, confirmed, setConfirmed, selection, setSelection, settings, updateSettings, recent, removeRecent, clearRecent, db, dbError, reloadDb],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): Store {
  const c = useContext(Ctx);
  if (!c) throw new Error("useApp outside AppProvider");
  return c;
}
