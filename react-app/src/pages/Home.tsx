/**
 * Home: one door per page - icon, title, one line (legacy js/views/home.js). No counts: the
 * Dashboard keeps the KPIs. Each card plays a small 3D scene once three.js has loaded; until
 * then (or with reduced motion, or without WebGL) it shows its still icon.
 */
import { useEffect, useRef } from "react";
import { shellHash, type ShellView } from "../shell";

const DOORS: Array<{ key: ShellView; icon: string; title: string; scene: string | null; desc: string }> = [
  { key: "dashboard", icon: "▦", title: "Dashboard", scene: "hourglass", desc: "Floor life, stock and alerts at a glance" },
  { key: "roll_pairs", icon: "◎", title: "Roll Pairs", scene: "roll", desc: "Register pairs, move them, measure length" },
  { key: "substrate_lots", icon: "▤", title: "Substrate Lots", scene: "stack", desc: "Lots, usage runs and what each ABF did" },
  { key: "pet2edge", icon: "⌖", title: "Edge Offset", scene: "gauge", desc: "Film centering, dummy panel and lot output" },
  { key: "analytics", icon: "▥", title: "Analytics", scene: "bars", desc: "Lifetimes, waste, forecast and bias" },
  { key: "settings", icon: "⚙", title: "Settings", scene: "gear", desc: "Users, lists, lot fields, look and data" },
  { key: "help", icon: "?", title: "Help", scene: null, desc: "Step-by-step guides for every task" },
];

export function HomePage() {
  const grid = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let engine: { mountAll(root: Element): void; teardown(): void } | null = null;
    let cancelled = false;
    import("../legacy/scenes").then((m) => m.loadScenes()).then((e) => {
      if (cancelled || !grid.current) return;
      engine = e;
      try { e.mountAll(grid.current); } catch { /* still icons */ }
    }).catch(() => { /* still icons */ });
    return () => { cancelled = true; try { engine?.teardown(); } catch { /* */ } };
  }, []);
  return <main className="page-stack home">
    <div className="home-hero"><h2>Floor life, stock and centering</h2><p className="home-sub">Every ABF roll pair, every substrate lot, every millimetre - pick a door.</p></div>
    <div className="home-grid" ref={grid}>{DOORS.map((d) =>
      <a key={d.key} className="home-card" href={shellHash(d.key)} data-scene={d.scene ?? undefined}>
        <span className="home-stage" aria-hidden="true"><span className="home-icon" aria-hidden="true">{d.icon}</span></span>
        <span className="home-tx"><b>{d.title}</b><span className="home-d">{d.desc}</span></span>
      </a>)}</div>
  </main>;
}
