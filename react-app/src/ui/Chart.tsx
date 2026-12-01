/**
 * Charts through the original Chart.js wrapper (legacy ui/charts.js): the same theme colours,
 * panel-style tooltips, grow-in animation and the full-screen button (top right of every chart).
 */
import type { ChartConfiguration } from "chart.js";
import { Legacy } from "./Legacy";

/** Reads a colour token from CSS so charts follow the theme. */
export function cssColor(name: string, fallback = "#888"): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();
  return v || fallback;
}

/** Series colours for projects etc., in the original order. */
export const SERIES = ["series-1", "series-2", "series-3", "series-4", "series-5", "series-6"];

interface ChartProps {
  /** Built again for every draw (and for the full-screen view), so it picks up the current theme. */
  config: () => ChartConfiguration;
  height: number;
  label: string;
  /** Called with the clicked data index. */
  onPick?: (index: number) => void;
  /** Changes whenever the data or theme changes; the chart is rebuilt then. */
  deps: unknown[];
  /** Full-screen button; on by default. */
  expand?: boolean | { title?: string; icon?: string };
}

export function Chart({ config, height, label, onPick, deps, expand = true }: ChartProps) {
  return <Legacy as="div" deps={[...deps, height]} make={(u) => u.chart(() => config(), {
    height, label, expand: expand === true ? { title: label } : expand || null,
    onPick: onPick ? (i: number) => onPick(i) : undefined,
  })} />;
}
