import { pairInsights } from "./insights.js";
import { remainingLengthM } from "./abf-domain.js";
import type { AbfData, AbfRoll, AbfRollPair, AbfSubstrateLot } from "../types/abf";

export function pairDetailRows(data: AbfData, pair: AbfRollPair, now = Date.now()) {
  const insight = pairInsights(data, now).find((item) => item.pair.id === pair.id);
  const rolls = data.rolls.filter((roll) => roll.pair_id === pair.id);
  const runs = data.usage_runs.filter((run) => run.pair_id === pair.id && !run.voided);
  const settings = Object.fromEntries(data.settings.map((setting) => {
    try { return [setting.key, JSON.parse(setting.value_json)]; } catch { return [setting.key, Number(setting.value_json)]; }
  }));
  const lengths = rolls.map((roll) => ({
    roll,
    ...remainingLengthM({
      initial_length_m: roll.initial_length_m,
      measurements: data.length_measurements.filter((measurement) => measurement.roll_id === roll.id),
      runs,
      position: roll.position,
      settings,
    }),
  }));
  const periods = data.condition_periods
    .filter((period) => rolls.some((roll) => roll.id === period.roll_id))
    .filter((period) => !period.voided)
    .sort((a, b) => new Date(String(b.start_ts)).getTime() - new Date(String(a.start_ts)).getTime());
  return { insight, rolls, runs, lengths, periods };
}

export function lotDetailRows(data: AbfData, lot: AbfSubstrateLot) {
  const runs = data.usage_runs.filter((run) => run.lot_id === lot.id && !run.voided)
    .sort((a, b) => new Date(String(b.run_ts)).getTime() - new Date(String(a.run_ts)).getTime());
  return {
    runs,
    usedM: runs.reduce((sum, run) => sum + (run.length_used_m ?? ((run.panels ?? 0) * (run.m_per_panel ?? 0.5) + (run.setups ?? 0) * (run.m_per_setup ?? 1))), 0),
    petValues: data.pet2edge_values.filter((value) => value.lot_id === lot.id && !value.voided),
  };
}

export function rollPositionLabel(roll: AbfRoll): string {
  return roll.position === "T" ? "Top" : roll.position === "B" ? "Bottom" : roll.position ?? "Roll";
}
