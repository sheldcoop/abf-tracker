/**
 * The Home page's 3D tile scenes: the legacy scene engine (scene3d.js) and its seven scenes, unchanged.
 * Loaded on demand by the Home page, so three.js is only downloaded when Home is opened.
 * three.js is bundled (no CDN), because Power Apps blocks outside scripts.
 */
import * as THREE from "three";
import "./globals";

(window as unknown as { THREE: unknown }).THREE = THREE;

export async function loadScenes() {
  await import("./scene3d.js");
  await Promise.all([
    import("./scenes/hourglass.js"), import("./scenes/roll.js"), import("./scenes/stack.js"), import("./scenes/gauge.js"),
    import("./scenes/bars.js"), import("./scenes/gear.js"), import("./scenes/welcome.js"),
  ]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (window as any).ABF.scene3d as { mountAll(root: Element): void; teardown(): void };
}
