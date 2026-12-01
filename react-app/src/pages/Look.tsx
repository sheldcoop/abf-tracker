/** Settings > Look: the office theme everyone starts with (legacy renderLook). */
import type { AbfData } from "../types/abf";
import { settingsObject } from "../domain/insights";
import { useStore } from "../store/StoreContext";
import { DEFAULT_THEME, THEMES, themeByKey } from "../ui/themes";

export function LookTab({ data }: { data: AbfData }) {
  const { run, toast } = useStore();
  const office = settingsObject(data).office_theme as string | null | undefined;
  const officeKey = themeByKey(office) ? office! : DEFAULT_THEME;
  const mine = document.documentElement.dataset.theme;
  async function pick(key: string) {
    if (key === officeKey) return;
    try {
      await run((s) => s.updateSettings({ office_theme: key === DEFAULT_THEME ? null : key }, "Office theme set in Settings > Look"));
      toast("success", `Everyone now starts with ${themeByKey(key)!.name} (unless they picked their own).`);
    } catch (e) { toast("error", `Could not save: ${(e as Error).message}`); }
  }
  return <section className="dpanel"><header className="dpanel-head"><h3>Look - the office theme</h3></header><div className="dpanel-body">
    <p className="hint">Everyone starts with {themeByKey(officeKey)!.name}. Click another card to change it for the whole office. A personal pick in the top bar always wins and is kept on that PC.</p>
    <div className="theme-grid">{THEMES.map((t) => {
      const isOffice = officeKey === t.key;
      return <button key={t.key} type="button" className={`theme-card ${isOffice ? "is-office" : ""}`} aria-pressed={isOffice}
        title={isOffice ? `${t.name} is the office default` : `Set ${t.name} as the office default`} onClick={() => void pick(t.key)}>
        <span className="theme-swatches" aria-hidden="true">{t.swatches.map((c) => <span key={c} className="theme-swatch" style={{ background: c }} />)}</span>
        <span className="theme-name"><b>{t.name}</b>{isOffice ? <span className="chip chip-ok">Office</span> : null}{mine === t.key ? <span className="chip chip-neutral">Showing</span> : null}</span>
        <span className="theme-mood hint">{t.mood}</span>
      </button>;
    })}</div>
  </div></section>;
}
