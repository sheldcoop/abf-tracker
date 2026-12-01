/**
 * The write rules of the app: the legacy store.js, running against data React loaded.
 * Every create/move/correct/void/archive goes through here, so the React app writes
 * the same records, IDs and audit entries as the HTML app.
 */
import "../legacy/globals";
import "../legacy/ui";   // the original components, before the exporter (it keeps a reference to ABF.ui)
import "../legacy/extra-fields.js";
import "../legacy/store.js";
import "../legacy/importer.js";
import "../legacy/exporter.js";
import type { AbfData } from "../types/abf";

/** Shape of the legacy store we use. Functions take the same arguments as in js/store.js. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type LegacyStore = Record<string, any> & {
  _react_attach(data: AbfData, userId: string, persist: (data: AbfData) => Promise<{ revision: number; saved_ts?: string | null }>): void;
  data(): AbfData;
};

export function legacyStore(): LegacyStore {
  return (window as unknown as { ABF: { store: LegacyStore } }).ABF.store;
}

export function legacyExtraFields() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (window as unknown as { ABF: { extraFields: any } }).ABF.extraFields;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function legacyImporter(): any { return (window as any).ABF.importer; }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function legacyExporter(): any { return (window as any).ABF.exporter; }
