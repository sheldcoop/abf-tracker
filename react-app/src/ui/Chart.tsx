import { useEffect, useRef } from "react";
import { Chart as ChartJS, registerables, type ChartConfiguration } from "chart.js";

ChartJS.register(...registerables);

/** Reads a colour token from CSS so charts follow the light/dark theme. */
export function cssColor(name: string, fallback = "#888"): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();
  return v || fallback;
}

/** Series colours for projects etc., in a fixed order. */
export const SERIES = ["series-1", "series-2", "series-3", "series-4", "series-5", "series-6"];

interface ChartProps {
  /** Built on every render so it picks up the current theme colours. */
  config: () => ChartConfiguration;
  height: number;
  label: string;
  /** Called with the clicked data index. */
  onPick?: (index: number) => void;
  /** Changes whenever the data or theme changes; the chart is rebuilt then. */
  deps: unknown[];
}

export function Chart({ config, height, label, onPick, deps }: ChartProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!canvas.current) return;
    const cfg = config();
    const text = cssColor("text-muted", "#9aa3b2");
    const grid = cssColor("border", "#2a3040");
    ChartJS.defaults.color = text;
    ChartJS.defaults.borderColor = grid;
    ChartJS.defaults.font.family = getComputedStyle(document.body).fontFamily;
    cfg.options = {
      responsive: true, maintainAspectRatio: false, animation: { duration: 300 },
      plugins: { legend: { position: "bottom", labels: { boxWidth: 10, boxHeight: 10 } } },
      onClick: onPick ? (_e, items) => { if (items[0]) onPick(items[0].index); } : undefined,
      ...cfg.options,
    };
    const chart = new ChartJS(canvas.current, cfg);
    return () => chart.destroy();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return <div className="chart-box" style={{ height }}><canvas ref={canvas} role="img" aria-label={label} /></div>;
}
