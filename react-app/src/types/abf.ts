export type AbfTimestamp = string | number;

export interface AbfUser {
  id: string;
  name: string;
  active: boolean;
  is_admin: boolean;
  email?: string;
}

export interface AbfSettingRow {
  key: string;
  value_json: string;
  version: number;
}

export interface AbfAuditRow {
  id: string;
  ts: AbfTimestamp;
  user_id: string | null;
  entity: string;
  entity_id: string | null;
  action: string;
  field: string | null;
  old_value: unknown;
  new_value: unknown;
  reason: string | null;
}

export interface AbfLifetimeProfile {
  id: string;
  grade_id?: string;
  room_max_h: number;
  fridge_max_h: number;
  freezer_max_h: number;
  thaw_penalty_room_h?: number;
  [key: string]: unknown;
}

export interface AbfGrade { id: string; name?: string; [key: string]: unknown; }
export interface AbfProject { id: string; name?: string; archived?: boolean; [key: string]: unknown; }
export interface AbfBuildup { id: string; name?: string; [key: string]: unknown; }
export interface AbfLocation {
  id: string;
  name?: string;
  rows?: number;
  cols?: number;
  [key: string]: unknown;
}

export interface AbfRollPair {
  id: string;
  grade_id?: string;
  archived?: boolean;
  created_ts?: AbfTimestamp;
  film_width_mm?: number;
  top_lot?: string;
  bottom_lot?: string;
  [key: string]: unknown;
}

export interface AbfRoll {
  id: string;
  pair_id?: string;
  position?: string;
  supplier_lot_no?: string;
  initial_length_m?: number;
  [key: string]: unknown;
}

export interface AbfConditionPeriod {
  id: string;
  roll_id?: string;
  condition?: "room" | "fridge" | "freezer" | string;
  start_ts?: AbfTimestamp;
  end_ts?: AbfTimestamp | null;
  thaw_penalty?: number;
  voided?: boolean;
  kind?: string;
  [key: string]: unknown;
}

export interface AbfSubstrateLot {
  id: string;
  project_id?: string | null;
  buildup_id?: string | null;
  created_ts?: AbfTimestamp;
  archived?: boolean;
  pet_tolerance_mm?: number;
  [key: string]: unknown;
}

export interface AbfUsageRun {
  id: string;
  pair_id?: string;
  lot_id?: string;
  run_ts: AbfTimestamp;
  panels?: number;
  setups?: number;
  m_per_panel?: number;
  m_per_setup?: number;
  length_used_m?: number;
  rolls_affected?: "T" | "B" | "S" | "both" | string;
  kind?: string;
  voided?: boolean;
  [key: string]: unknown;
}

export interface AbfLengthMeasurement {
  id: string;
  roll_id?: string;
  ts: AbfTimestamp;
  measured_length_m: number;
  expected_length_m?: number;
  kind?: string;
  voided?: boolean;
  [key: string]: unknown;
}

export interface AbfPet2EdgeValue {
  id: string;
  lot_id?: string;
  stage?: "output" | "dummy" | string;
  side?: "front" | "back" | string;
  corner?: "TL" | "TR" | "BL" | "BR" | string;
  edge?: "tb" | "lr" | string;
  value_mm?: number;
  ts?: AbfTimestamp;
  voided?: boolean;
  [key: string]: unknown;
}

export interface AbfData {
  schema_version: number;
  revision: number;
  saved_ts: string | null;
  saved_by: string | null;
  users: AbfUser[];
  settings: AbfSettingRow[];
  lifetime_profiles: AbfLifetimeProfile[];
  abf_grades: AbfGrade[];
  projects: AbfProject[];
  buildups: AbfBuildup[];
  locations: AbfLocation[];
  roll_pairs: AbfRollPair[];
  rolls: AbfRoll[];
  condition_periods: AbfConditionPeriod[];
  substrate_lots: AbfSubstrateLot[];
  usage_runs: AbfUsageRun[];
  length_measurements: AbfLengthMeasurement[];
  pet2edge_values: AbfPet2EdgeValue[];
  audit_log: AbfAuditRow[];
  legacy_id_map: Record<string, unknown>[];
  /** Admin-defined extra lot fields (definitions). */
  lot_fields?: Array<Record<string, unknown> & { id: string }>;
}
