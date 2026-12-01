// Must be imported before the legacy scripts: they read window.ABF at load time.
import * as domain from "../domain/abf-domain";

const w = window as unknown as { ABF?: Record<string, unknown> };
w.ABF = w.ABF || {};
w.ABF.domain = domain;
w.ABF.config = { get: () => ({ data_backend: "react" }) };
