/** Display helpers ported from the legacy js/ui/core.js and js/store.js. */
import type { AbfData, AbfRollPair } from "../types/abf";
import { settingsObject } from "../domain/insights";

export type DisplayStatus = "ok" | "warning" | "critical" | "expired" | "blocked" | "neutral";

export const STATUS_LABEL: Record<DisplayStatus, string> = {
  ok: "OK", warning: "Warning", critical: "Critical", expired: "Expired", blocked: "Blocked", neutral: "Unknown",
};
export const CONDITION_LABEL: Record<string, string> = { freezer: "Freezer", fridge: "Fridge", room: "Room" };

/** The one rule for which status the UI shows: expired beats blocked-by-length. */
export function displayStatus(s: { status?: string; expired?: boolean; blocked?: boolean; blocked_by_length?: boolean } | string | null | undefined): DisplayStatus {
  if (!s) return "neutral";
  if (typeof s === "string") return s as DisplayStatus;
  if (s.expired) return "expired";
  if (s.blocked || s.blocked_by_length) return "blocked";
  return (s.status as DisplayStatus) || "neutral";
}

export function formatNumber(value: number | null | undefined, decimals?: number): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "-";
  return new Intl.NumberFormat("en-GB", {
    minimumFractionDigits: decimals || 0, maximumFractionDigits: decimals === undefined ? 0 : decimals,
  }).format(value);
}
export const formatMetres = (v: number) => (Number.isFinite(v) ? `${formatNumber(v, 1)} m` : "-");
export const formatPct = (v: number) => (Number.isFinite(v) ? `${formatNumber(v, 1)} %` : "-");
export const signed = (v: number) => `${v >= 0 ? "+" : ""}${formatNumber(v, 2)}`;

/** "12 d 7 h" / "7 h 30 min" / "45 min". */
export function formatDurationH(hours: number): string {
  if (!Number.isFinite(hours)) return "-";
  if (hours < 0) hours = 0;
  if (hours < 48) {
    const mins = Math.round(hours * 60);
    if (mins < 60) return `${mins} min`;
    const h = Math.floor(mins / 60), m = mins % 60;
    return m ? `${h} h ${m} min` : `${h} h`;
  }
  const total = Math.round(hours);
  const days = Math.floor(total / 24), rem = total % 24;
  return rem ? `${days} d ${rem} h` : `${days} d`;
}

/** dd.mm.yyyy in Vienna time (legacy ui.formatDate). */
export function formatDate(ts: string | number | Date): string {
  return formatTs(ts) === "-" ? "-" : formatTs(ts).slice(0, 10);
}

export function getSetting<T = unknown>(data: AbfData, key: string, fallback?: T): T {
  const value = settingsObject(data)[key];
  return (value === undefined ? fallback : value) as T;
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** "5Y14-707-A02" + "5Y14-707-B02" -> "5Y14-707-A02/B02". */
export function compressLots(top?: string, bottom?: string): string {
  const t = (top || "").trim(), b = (bottom || "").trim();
  if (!t) return b;
  if (!b || t === b) return t;
  let i = 0;
  while (i < t.length && i < b.length && t[i] === b[i]) i++;
  const cut = Math.max(t.lastIndexOf("-", i - 1), t.lastIndexOf("_", i - 1), t.lastIndexOf(" ", i - 1));
  if (cut < 4) return `${t} · ${b}`;
  return `${t}/${b.slice(cut + 1)}`;
}

/** How a pair is known at the bench: its supplier lots, Top first. */
export function pairLotLabel(data: AbfData, pair: AbfRollPair | undefined): string {
  if (!pair) return "";
  const rolls = data.rolls.filter((r) => r.pair_id === pair.id);
  const top = rolls.find((r) => r.position === "T");
  const bottom = rolls.find((r) => r.position === "B");
  if (!top && !bottom) return rolls.length ? String(rolls[0].supplier_lot_no || pair.id) : pair.id;
  if (!top || !bottom) return String((top || bottom)!.supplier_lot_no || pair.id);
  return compressLots(top.supplier_lot_no, bottom.supplier_lot_no) || pair.id;
}

export function gradeLabel(data: AbfData, pair: AbfRollPair | undefined): string {
  const grade = pair ? data.abf_grades.find((g) => g.id === pair.grade_id) : undefined;
  const abf = isNum(pair?.abf_thickness_um) ? pair!.abf_thickness_um
    : isNum(grade?.abf_thickness_um) ? grade!.abf_thickness_um : getSetting<number>(data, "calc_abf_um");
  const name = grade ? String(grade.name) : "Unknown grade";
  return isNum(abf) ? `${name} · ${abf} µm` : name;
}

/** Short lot labels for chart axes: last 5 digits of a long number, buildup code when ambiguous. */
export function shortLotLabels(data: AbfData): Record<string, string> {
  const base: Record<string, string> = {}, count: Record<string, number> = {};
  for (const l of data.substrate_lots) {
    const name = String(l.name || l.id);
    const m = name.match(/^(\d{6,})(.*)$/);
    const b = m ? m[1].slice(-5) + m[2] : name.length > 12 ? `…${name.slice(-11)}` : name;
    base[l.id] = b;
    count[b] = (count[b] || 0) + 1;
  }
  const out: Record<string, string> = {};
  for (const l of data.substrate_lots) {
    const code = count[base[l.id]] > 1 && l.buildup_id ? String(data.buildups.find((x) => x.id === l.buildup_id)?.code ?? "") : "";
    out[l.id] = base[l.id] + (code ? ` ${code}` : "");
  }
  return out;
}

/** dd.mm.yyyy hh:mm in Vienna time (legacy ui.formatTs). */
export function formatTs(ts: string | number | Date | null | undefined): string {
  if (!ts) return "-";
  const d = ts instanceof Date ? ts : new Date(typeof ts === "number" ? ts : String(ts));
  if (Number.isNaN(d.getTime())) return "-";
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Vienna", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.day}.${p.month}.${p.year} ${p.hour}:${p.minute}`;
}

/** Whole days / hours / minutes / seconds of a duration in hours, for a live countdown. */
export function countdownParts(hours: number) {
  const total = Math.max(0, Math.floor((Number.isFinite(hours) ? hours : 0) * 3600));
  return { days: Math.floor(total / 86400), hours: Math.floor((total % 86400) / 3600), minutes: Math.floor((total % 3600) / 60), seconds: total % 60 };
}

export const POSITION_LABEL: Record<string, string> = { T: "Top", B: "Bottom", S: "Single" };
export const rollsLabel = (affected?: string | null) =>
  !affected || affected === "both" ? "Both" : ({ T: "Top only", B: "Bottom only", S: "Single" } as Record<string, string>)[affected] ?? affected;
