// Must be imported before the legacy scripts: they read window.ABF at load time.
import * as domain from "../domain/abf-domain";
import { CONDITION_LABEL, formatTs, STATUS_LABEL } from "../ui/format";

const w = window as unknown as { ABF?: Record<string, unknown> };
w.ABF = w.ABF || {};
w.ABF.domain = domain;
w.ABF.config = { get: () => ({ data_backend: "react" }) };
// The legacy exporter and scene engine read these helpers from window.ABF.ui.
w.ABF.ui = {
  formatTs, STATUS_LABEL, CONDITION_LABEL,
  reducedMotion: () => { try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; } },
};
