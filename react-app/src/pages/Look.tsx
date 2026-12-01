/** Settings > Look: the office theme everyone starts with (legacy renderLook). */
import type { AbfData } from "../types/abf";
import { settingsObject } from "../domain/insights";
import { useStore } from "../store/StoreContext";
import { DEFAULT_THEME, THEMES, themeByKey } from "../ui/themes";
import { Icon } from "../ui/kit";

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
  return <div className="card"><div className="card-head"><Icon name="contrast" size={16} /><h2>Look - the office theme</h2><div className="spacer" /></div>
    <p className="status-sub">Everyone starts with {themeByKey(officeKey)!.name}. Click another card to change it for the whole office. A personal pick in the user menu (Theme) always wins and is kept on that PC.</p>
    <div className="theme-grid">{THEMES.map((t) => {
      const isOffice = officeKey === t.key;
      return <button key={t.key} type="button" className={`theme-card${isOffice ? " is-office" : ""}`} aria-pressed={isOffice}
        title={isOffice ? `${t.name} is the office default` : `Set ${t.name} as the office default`} onClick={() => void pick(t.key)}>
        <span className="theme-swatches" aria-hidden="true">{t.swatches.map((c) => <span key={c} className="theme-swatch" style={{ background: c }} />)}</span>
        <span className="theme-name"><b>{t.name}</b>{isOffice ? <span className="chip ok">Office</span> : null}{mine === t.key ? <span className="chip neutral">Showing</span> : null}</span>
        <span className="theme-mood">{t.mood}</span>
      </button>;
    })}</div>
  </div>;
}
