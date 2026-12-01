import { pairSummary } from "./abf-domain.js";
import type { AbfData, AbfRollPair } from "../types/abf";

export type PairInsight = ReturnType<typeof pairSummary> & { pair: AbfRollPair; roll_records: AbfData["rolls"] };

/** All settings as a plain object (numbers stay numbers, ids stay strings), like the legacy store. */
export function settingsObject(data: AbfData): Record<string, unknown> {
  return Object.fromEntries(data.settings.map((setting) => {
    try {
      return [setting.key, JSON.parse(setting.value_json)];
    } catch {
      return [setting.key, undefined];
    }
  }));
}

/** Lifetime profile for a grade: the grade's own profile, else the default profile setting (legacy store.profileForGrade). */
export function profileForGrade(data: AbfData, gradeId: string | undefined, settings = settingsObject(data)) {
  const grade = data.abf_grades.find((row) => row.id === gradeId);
  const id = (grade?.profile_id as string | null | undefined) || (settings.default_profile_id as string | undefined);
  return data.lifetime_profiles.find((profile) => profile.id === id) ?? null;
}

export function pairInsights(data: AbfData, now = Date.now()): PairInsight[] {
  const settings = settingsObject(data);
  return data.roll_pairs.map((pair) => {
    const rolls = data.rolls.filter((roll) => roll.pair_id === pair.id);
    const summary = pairSummary({
      rolls: rolls.map((roll) => ({
        roll,
        periods: data.condition_periods.filter((period) => period.roll_id === roll.id),
        measurements: data.length_measurements.filter((measurement) => measurement.roll_id === roll.id),
        runs: data.usage_runs.filter((run) => run.pair_id === pair.id),
      })),
      profile: profileForGrade(data, pair.grade_id, settings),
      settings,
      now_ts: now,
    });
    return { ...summary, pair, roll_records: rolls };
  });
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

