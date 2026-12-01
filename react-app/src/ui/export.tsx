/** CSV export, ported from legacy js/exporter.js (csvOf / exportRows / rowsButton). Excel opens it directly. */
import { useStore } from "../store/StoreContext";

export type Cell = string | number | boolean | null | undefined;

export function csvOf(rows: Cell[][]): string {
  return "﻿" + rows.map((row) => row.map((cell) => {
    if (cell === null || cell === undefined) return "";
    const s = String(cell);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(",")).join("\r\n");
}

export function download(content: string, filename: string, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

const viennaDate = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Vienna", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

/** Download rows ([[header...], [cells...]]) as CSV; returns the number of data rows. */
export function exportRows(name: string, rows: Cell[][], filename?: string): number {
  if (!rows || rows.length < 2) throw new Error("Nothing to export.");
  const base = filename || `abf_${name.toLowerCase().replace(/[^a-z0-9]+/g, "_")}_${viennaDate()}`;
  download(csvOf(rows), `${base}.csv`, "text/csv;charset=utf-8;");
  return rows.length - 1;
}

/** A small "Export" button for one chart's table; getRows() builds it on click. */
export function ExportButton({ name, getRows }: { name: string; getRows: () => Cell[][] }) {
  const { toast } = useStore();
  return <button type="button" className="btn btn-sm" title="Download this table as CSV (Excel opens it)" onClick={() => {
    try { toast("success", `${exportRows(name, getRows())} rows downloaded as CSV.`); }
    catch (e) { toast("error", `Export failed: ${e instanceof Error ? e.message : e}`); }
  }}>⭳ Export</button>;
}
