import { createContext, useContext } from "react";
import type { LegacyStore } from "./abf-store";

export interface StoreApi {
  store: LegacyStore;
  /**
   * Runs one write (e.g. s => s.createPair({...})), then refreshes the screens.
   * Resolves with what the write returned; rejects with its error (validation or save).
   */
  run<T>(write: (store: LegacyStore) => Promise<T> | T): Promise<T>;
  toast(kind: "success" | "error" | "info", message: string): void;
  /**
   * Replaces the whole dataset (JSON import, start fresh): saved through the repository, then reloaded.
   * Outside the legacy store rules on purpose; callers ask for confirmation first.
   */
  replaceAll(data: import("../types/abf").AbfData): Promise<void>;
  /** Where the data is stored (Settings → Admin uses it for "Restore an earlier version"). */
  dataService: import("../services/abf-service").AbfDataService;
}

export const StoreContext = createContext<StoreApi | null>(null);

export function useStore(): StoreApi {
  const api = useContext(StoreContext);
  if (!api) throw new Error("useStore must be used inside StoreContext");
  return api;
}
