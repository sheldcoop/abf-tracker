import type { AbfData } from "./types/abf";

export type ShellView = "dashboard" | "roll_pairs" | "substrate_lots" | "pet2edge" | "analytics" | "settings" | "help";
export type SearchResult = { kind: "Pair" | "Lot" | "Supplier" | "PET2EDGE"; label: string; sub: string; view: ShellView; id?: string };

const routeViews: Record<string, ShellView> = {
  dashboard: "dashboard", pairs: "roll_pairs", roll_pairs: "roll_pairs", lots: "substrate_lots",
  substrate_lots: "substrate_lots", pet2edge: "pet2edge", analytics: "analytics", settings: "settings", help: "help",
};
const viewRoutes: Record<ShellView, string> = {
  dashboard: "dashboard", roll_pairs: "pairs", substrate_lots: "lots", pet2edge: "pet2edge",
  analytics: "analytics", settings: "settings", help: "help",
};

export function parseShellHash(hash: string): { view: ShellView; selectedId?: string; query?: string; status?: string; invalidRoute?: string } {
  const raw = hash.replace(/^#\/?/, "");
  const [path, queryString] = raw.split("?");
  const segments = path.split("/").filter(Boolean);
  const first = segments[0] ?? "";
  const view = routeViews[first] ?? "dashboard";
  const params = new URLSearchParams(queryString ?? "");
  return {
    view,
    selectedId: segments[1] ? decodeURIComponent(segments[1]) : undefined,
    query: params.get("q") ?? undefined,
    status: params.get("status") ?? undefined,
    invalidRoute: first && !routeViews[first] ? first : undefined,
  };
}

export function shellHash(view: ShellView, selectedId?: string, params?: Record<string, string>): string {
  const query = new URLSearchParams(params);
  return `#/${viewRoutes[view]}${selectedId ? `/${encodeURIComponent(selectedId)}` : ""}${query.toString() ? `?${query}` : ""}`;
}

export function searchRecords(data: AbfData, input: string, limit = 8): SearchResult[] {
  const q = input.trim().toLowerCase();
  if (!q) return [];
  const out: SearchResult[] = [];
  const add = (result: SearchResult) => { if (out.length < limit && `${result.label} ${result.sub}`.toLowerCase().includes(q)) out.push(result); };
  for (const pair of data.roll_pairs) {
    const rolls = data.rolls.filter((roll) => roll.pair_id === pair.id);
    add({ kind: "Pair", label: pair.id, sub: `${pair.grade_id ?? "Unassigned"} · ${rolls.map((r) => r.supplier_lot_no ?? "").join(" ")}`, view: "roll_pairs", id: pair.id });
    for (const roll of rolls) if (roll.supplier_lot_no) add({ kind: "Supplier", label: roll.supplier_lot_no, sub: `Supplier lot · ${pair.id}`, view: "roll_pairs", id: pair.id });
  }
  for (const lot of data.substrate_lots) add({ kind: "Lot", label: String(lot.name ?? lot.id), sub: lot.id, view: "substrate_lots", id: lot.id });
  for (const value of data.pet2edge_values) add({ kind: "PET2EDGE", label: String(value.value_mm ?? "Reading"), sub: `${value.lot_id ?? "Unknown lot"} · ${value.stage ?? ""} ${value.side ?? ""}`, view: "pet2edge", id: value.lot_id });
  return out;
}

export interface StatusSummary { active: number; ok: number; warning: number; critical: number; blocked: number; expired: number; lowLength: number }
export function statusSummary(data: AbfData): StatusSummary {
  const result: StatusSummary = { active: 0, ok: 0, warning: 0, critical: 0, blocked: 0, expired: 0, lowLength: 0 };
  for (const pair of data.roll_pairs) {
    if (pair.archived) continue;
    result.active++;
    const rolls = data.rolls.filter((roll) => roll.pair_id === pair.id);
    const lengths = rolls.map((roll) => Number(roll.remaining_length_m ?? roll.length_remaining_m ?? roll.initial_length_m ?? 0));
    const blocked = lengths.some((length) => length <= 0);
    const low = !blocked && lengths.some((length) => length > 0 && length < 5);
    if (blocked) { result.blocked++; result.expired++; } else if (low) { result.warning++; result.lowLength++; } else result.ok++;
  }
  return result;
}
