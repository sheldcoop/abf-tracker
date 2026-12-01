/** Theme registry, ported from legacy js/themes.js. Colour tokens live in styles/app.css (the original stylesheet). */
export interface Theme { key: string; name: string; scheme: "dark" | "light"; group: string; mood: string; swatches: string[] }

export const DEFAULT_THEME = "dark";
export const THEMES: Theme[] = [
  { key: "dark", name: "Dark", scheme: "dark", group: "Main", mood: "Mission Control: near-black room, glowing sky actions. The default.", swatches: ["#0A0E14", "#111822", "#38BDF8", "#E6EDF3"] },
  { key: "light", name: "Light", scheme: "light", group: "Main", mood: "Bright room, hairlines, deep blue ink.", swatches: ["#EDF1F6", "#FFFFFF", "#0369A1", "#0F1B2A"] },
  { key: "copper", name: "Copper", scheme: "dark", group: "Main", mood: "The PCB panel: dark laminate room, copper accents.", swatches: ["#171008", "#211710", "#E0915A", "#F7EDE3"] },
  { key: "hc", name: "High contrast", scheme: "dark", group: "Access", mood: "Pure black, white lines, no glows. Maximum legibility.", swatches: ["#000000", "#000000", "#FFDD00", "#FFFFFF"] },
];
export const themeByKey = (key?: string | null) => THEMES.find((t) => t.key === key) ?? null;

const personalKey = (userEmail: string) => `abf.theme.${userEmail.toLowerCase()}`;
export function personalTheme(userEmail: string): string | null {
  try { const k = localStorage.getItem(personalKey(userEmail)); return themeByKey(k) ? k : null; } catch { return null; }
}
export function setPersonalTheme(userEmail: string, key: string | null) {
  try { if (key) localStorage.setItem(personalKey(userEmail), key); else localStorage.removeItem(personalKey(userEmail)); } catch { /* private mode */ }
}

/** Personal pick (kept on this PC) wins, then the office default from Settings > Look, then Dark. */
export function resolveTheme(userEmail: string, officeTheme?: unknown): string {
  return personalTheme(userEmail) ?? (themeByKey(officeTheme as string) ? (officeTheme as string) : DEFAULT_THEME);
}

export function applyTheme(key: string) {
  const t = themeByKey(key) ?? themeByKey(DEFAULT_THEME)!;
  document.documentElement.dataset.theme = t.key;
  document.documentElement.style.colorScheme = t.scheme;
}
