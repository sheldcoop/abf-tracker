/**
 * The original app's visual components (ui/*.js), unchanged: icons, panel, KPI tile, life bar,
 * hourglass, film roll and lot tag, tooltips, dialogs and the Chart.js wrapper with its
 * full-screen button. React pages mount them through <Legacy> (ui/Legacy.tsx), so the app looks
 * exactly like the HTML version.
 */
import { Chart, registerables } from "chart.js";
import "./globals";
import "./ui/core.js";
import "./ui/components.js";
import "./ui/hourglass.js";
import "./ui/roll.js";
import "./ui/overlays.js";
import "./ui/charts.js";

Chart.register(...registerables);
(window as unknown as { Chart: unknown }).Chart = Chart;   // charts.js reads window.Chart when drawing

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const ui = (window as any).ABF.ui as any;
