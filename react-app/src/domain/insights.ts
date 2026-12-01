import { dataReadiness, pairSummary, type SnapshotCounts } from "./abf-domain.js";
import type { AbfData, AbfRollPair } from "../types/abf";

export type PairInsight = ReturnType<typeof pairSummary> & { pair: AbfRollPair };

function settingsObject(data: AbfData): Record<string, number> {
  return Object.fromEntries(data.settings.map((setting) => {
    try {
      const value = JSON.parse(setting.value_json);
      return [setting.key, typeof value === "number" ? value : Number(value)];
    } catch {
      return [setting.key, Number.NaN];
    }
  }));
}

export function pairInsights(data: AbfData, now = Date.now()): PairInsight[] {
  const settings = settingsObject(data);
  const profiles = new Map(data.lifetime_profiles.map((profile) => [profile.grade_id, profile]));
  return data.roll_pairs.map((pair) => {
    const rolls = data.rolls.filter((roll) => roll.pair_id === pair.id);
    const summary = pairSummary({
      rolls: rolls.map((roll) => ({
        roll,
        periods: data.condition_periods.filter((period) => period.roll_id === roll.id),
        measurements: data.length_measurements.filter((measurement) => measurement.roll_id === roll.id),
        runs: data.usage_runs.filter((run) => run.pair_id === pair.id),
      })),
      profile: profiles.get(pair.grade_id) ?? null,
      settings,
      now_ts: now,
    });
    return { ...summary, pair };
  });
}

export interface AnalyticsPoint { label: string; value: number; detail?: string }
export interface AnalyticsSnapshot {
  readiness: ReturnType<typeof dataReadiness>;
  floorLife: AnalyticsPoint[];
  material: AnalyticsPoint[];
  logistics: AnalyticsPoint[];
  totals: { usageM: number; panels: number; setups: number; activePairs: number; averageFloorLife: number };
}

function dateLabel(value: string | number | undefined): string {
  if (value === undefined) return "Unknown";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unknown" : date.toISOString().slice(0, 10);
}

export function analyticsSnapshot(data: AbfData, from?: number, to = Date.now()): AnalyticsSnapshot {
  const pairs = pairInsights(data, to).filter(({ pair }) => !pair.archived);
  const inRange = (value: string | number | undefined) => {
    if (value === undefined) return false;
    const time = new Date(value).getTime();
    return Number.isFinite(time) && time >= (from ?? -Infinity) && time <= to;
  };
  const floorLife = [
    { label: "OK", value: pairs.filter((item) => item.status === "ok").length },
    { label: "Warning", value: pairs.filter((item) => item.status === "warning").length },
    { label: "Critical", value: pairs.filter((item) => item.status === "critical").length },
    { label: "Blocked", value: pairs.filter((item) => item.status === "blocked" || item.status === "expired").length },
  ];
  const usage = data.usage_runs.filter((run) => !run.voided && inRange(run.run_ts));
  const materialMap = new Map<string, number>();
  for (const run of usage) {
    const label = run.lot_id ?? "Unassigned";
    const amount = typeof run.length_used_m === "number"
      ? run.length_used_m
      : (run.panels ?? 0) * (run.m_per_panel ?? 0.5) + (run.setups ?? 0) * (run.m_per_setup ?? 1);
    materialMap.set(label, (materialMap.get(label) ?? 0) + amount);
  }
  const logisticsMap = new Map<string, number>();
  for (const run of usage) {
    const label = dateLabel(run.run_ts);
    logisticsMap.set(label, (logisticsMap.get(label) ?? 0) + 1);
  }
  const usageM = Array.from(materialMap.values()).reduce((sum, value) => sum + value, 0);
  return {
    readiness: dataReadiness(data),
    floorLife,
    material: Array.from(materialMap, ([label, value]) => ({ label, value, detail: `${value.toFixed(1)} m used` })).sort((a, b) => b.value - a.value).slice(0, 8),
    logistics: Array.from(logisticsMap, ([label, value]) => ({ label, value, detail: `${value} run${value === 1 ? "" : "s"}` })).slice(-8),
    totals: {
      usageM,
      panels: usage.reduce((sum, run) => sum + (run.panels ?? 0), 0),
      setups: usage.reduce((sum, run) => sum + (run.setups ?? 0), 0),
      activePairs: pairs.length,
      averageFloorLife: pairs.length ? pairs.reduce((sum, item) => sum + item.pct, 0) / pairs.length : 0,
    },
  };
}

export function statusCounts(data: AbfData, now = Date.now()) {
  const result = { active: 0, ok: 0, warning: 0, critical: 0, blocked: 0, expired: 0, lowLength: 0 };
  for (const item of pairInsights(data, now)) {
    if (item.pair.archived) continue;
    result.active++;
    if (item.status === "ok" || item.status === "warning" || item.status === "critical" || item.status === "blocked") result[item.status]++;
    if (item.expired) result.expired++;
    if (item.low_length) result.lowLength++;
  }
  return result;
}

export type InsightCounts = SnapshotCounts;
