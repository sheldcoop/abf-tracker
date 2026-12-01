/**
 * Settings, ported from legacy js/views/settings.js with the agreed changes:
 *  - no PIN: admins are users with "Administrator" ticked, matched to the Microsoft sign-in by email;
 *  - Users tab with email; no folder backups (SharePoint keeps version history) - a JSON download instead.
 * Every write goes through the legacy store rules.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from "react";
import type { DataVersion } from "../repositories/abf-repository";
import type { AbfData } from "../types/abf";
import { CONDITIONS, remainingLengthM } from "../domain/abf-domain";
import { settingsObject } from "../domain/insights";
import { legacyExporter, legacyExtraFields, legacyImporter } from "../store/abf-store";
import { useStore } from "../store/StoreContext";
import { needsAdminSetup, type CurrentUser } from "../identity/current-user";
import { shellHash } from "../shell";
import { Dialog, Field } from "../ui/Dialog";
import { download } from "../ui/export";
import { CONDITION_LABEL, formatMetres, formatNumber, formatTs } from "../ui/format";
import { ReasonDialog } from "./PairDialogs";
import { LookTab } from "./Look";

type Tab = "users" | "lists" | "profiles" | "thresholds" | "look" | "locations" | "health" | "import" | "audit" | "admin";
const TABS: Array<[Tab, string]> = [["users", "Users"], ["lists", "Lists"], ["profiles", "Lifetime profiles"], ["thresholds", "Thresholds"], ["look", "Look"],
  ["locations", "Locations"], ["health", "Health"], ["import", "Import / export"], ["audit", "Audit log"], ["admin", "Admin"]];

/** A dialog the page shows; null when none. */
type Open = React.ReactNode | null;

export function SettingsPage({ data, isAdmin, currentUser }: { data: AbfData; isAdmin: boolean; currentUser: CurrentUser }) {
  const [tab, setTab] = useState<Tab>("users");
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);
  if (!isAdmin) {
    const admins = data.users.filter((u) => u.active && u.is_admin).map((u) => u.name);
    return <main className="page-stack"><div className="page-title"><div><h2>Settings</h2><p className="muted">Lists, profiles, thresholds and the audit log</p></div></div>
      <section className="dpanel"><div className="dpanel-body dempty"><strong>Settings are for administrators</strong>
        <p>You are signed in as {currentUser.name} ({currentUser.email}). Ask an administrator{admins.length ? ` (${admins.join(", ")})` : ""} to tick "Administrator" for you under Settings &gt; Users.</p></div></section></main>;
  }
  const ctx = { data, setOpen, close, currentUser };
  return <main className="page-stack settings">
    <div className="page-title"><div><h2>Settings</h2><p className="muted">Lists, profiles, thresholds and the audit log</p></div></div>
    {needsAdminSetup(data) && currentUser.source === "power-apps" ? <div className="setup-banner" role="status">
      <strong>First-time setup.</strong> No administrator has an email yet, so everyone signed in is treated as an administrator. Open Users, add your email
      ({currentUser.email}) to your user and tick Administrator. From then on only listed administrators can change settings.</div> : null}
    <div className="tabs settings-tabs" role="tablist">{TABS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={`tab ${tab === k ? "active" : ""}`} onClick={() => setTab(k)}>{l}</button>)}</div>
    <div className="tab-body">
      {tab === "users" ? <UsersTab {...ctx} /> : null}
      {tab === "lists" ? <ListsTab {...ctx} /> : null}
      {tab === "profiles" ? <ProfilesTab {...ctx} /> : null}
      {tab === "thresholds" ? <ThresholdsTab {...ctx} /> : null}
      {tab === "look" ? <LookTab data={data} /> : null}
      {tab === "locations" ? <LocationsTab {...ctx} /> : null}
      {tab === "health" ? <HealthTab data={data} /> : null}
      {tab === "import" ? <ImportTab {...ctx} /> : null}
      {tab === "audit" ? <AuditTab data={data} /> : null}
      {tab === "admin" ? <AdminTab {...ctx} /> : null}
    </div>
    {open}
  </main>;
}

type Ctx = { data: AbfData; setOpen: (n: Open) => void; close: () => void; currentUser: CurrentUser };

function Card({ title, actions, children }: { title: string; actions?: React.ReactNode; children: React.ReactNode }) {
  return <section className="dpanel"><header className="dpanel-head"><h3>{title}</h3><div className="head-actions">{actions}</div></header><div className="dpanel-body">{children}</div></section>;
}
const Chip = ({ on, yes = "Active", no = "Hidden" }: { on: boolean; yes?: string; no?: string }) => <span className={`chip chip-${on ? "ok" : "neutral"}`}>{on ? yes : no}</span>;
const Table = ({ head, children }: { head: string[]; children: React.ReactNode }) =>
  <div className="table-card"><table className="grid"><thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;
const nothingChanged = (e: unknown) => e instanceof Error && /Nothing was changed/.test(e.message);

/* ------------------------------------------------------------------ users */

function UsersTab({ data, setOpen, close, currentUser }: Ctx) {
  return <Card title="Users" actions={<button type="button" className="btn-primary" onClick={() => setOpen(<UserDialog onClose={close} />)}>＋ Add user</button>}>
    <p className="hint">People sign in with their Microsoft account. The email links the sign-in to a user here; Administrators can open Settings. Old audit entries keep the names they were written with.</p>
    <Table head={["Name", "Email", "Role", "Active", ""]}>{data.users.map((u) => <tr key={u.id}>
      <td><strong>{u.name}</strong>{u.email && u.email.toLowerCase() === currentUser.email.toLowerCase() ? <span className="chip chip-neutral">you</span> : null}</td>
      <td className="mono">{u.email || <span className="hint">not linked</span>}</td><td>{u.is_admin ? "Admin" : "User"}</td><td><Chip on={u.active} yes="Active" no="Deactivated" /></td>
      <td><button type="button" className="btn btn-sm" onClick={() => setOpen(<UserDialog user={u} onClose={close} />)}>Edit</button></td></tr>)}</Table>
  </Card>;
}

function UserDialog({ user, onClose }: { user?: AbfData["users"][number]; onClose: () => void }) {
  const { run, toast } = useStore();
  const [f, setF] = useState({ name: user?.name ?? "", email: user?.email ?? "", admin: !!user?.is_admin, active: user ? user.active !== false : true });
  return <Dialog title={user ? `Edit ${user.name}` : "Add user"} submitLabel={user ? "Save" : "Add"} onClose={onClose} onSubmit={async () => {
    if (!f.name.trim()) return "Enter a name";
    if (f.email.trim() && !/^[^@\s]+@[^@\s]+$/.test(f.email.trim())) return "Enter a valid email, or leave it empty";
    try {
      await run((s) => user ? s.updateUser({ user_id: user.id, fields: { name: f.name.trim(), email: f.email.trim(), is_admin: f.admin, active: f.active } })
        : s.createUser({ name: f.name.trim(), email: f.email.trim(), is_admin: f.admin }));
    } catch (e) { if (nothingChanged(e)) return; throw e; }
    toast("success", "User saved.");
  }}>
    <Field label="Name"><input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
    <Field label="Microsoft account email" hint="The address people sign in with, e.g. name@ats.net."><input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
    <label className="check"><input type="checkbox" checked={f.admin} onChange={(e) => setF({ ...f, admin: e.target.checked })} /> Administrator</label>
    {user ? <label className="check"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Active</label> : null}
  </Dialog>;
}

/* ------------------------------------------------------------------ lists */

function ListsTab({ data, setOpen, close }: Ctx) {
  const { run, store, toast } = useStore();
  const settings = settingsObject(data);
  const widths = (settings.film_widths_mm as number[] | undefined) ?? [];
  const [width, setWidth] = useState("");
  const defaultName = String(data.lifetime_profiles.find((p) => p.id === settings.default_profile_id)?.name ?? "none");
  const setWidths = async (list: number[]) => { try { await run((s) => s.updateSettings({ film_widths_mm: list }, "Film width list changed")); } catch (e) { toast("error", `Could not save: ${(e as Error).message}`); } };
  const del = (collection: string, row: { id: string }, name: string) => <button type="button" className="btn-ghost danger-text" aria-label={`Delete ${name}`} onClick={() => {
    const usage = store.entryUsage(collection, row.id);
    if (usage.count) return setOpen(<Dialog title={`Cannot delete ${name}`} onClose={close}><p>{name} is still used by {usage.text}. Deleting it would leave them without a name. Hide it instead: Edit, then untick Active. Hidden entries stay in the history but are no longer offered in lists.</p></Dialog>);
    setOpen(<ReasonDialog title={`Delete ${name}`} confirmLabel="Delete" danger onClose={close} message={`${name} is not used anywhere. Deleting removes it for good; the audit log keeps a record. Why?`}
      onConfirm={async (reason) => { await run((s) => s.deleteListEntry(collection, row.id, reason)); toast("success", `${name} deleted.`); }} />);
  }}>Delete</button>;
  const fields: any[] = store.listLotFields(true);
  const XF = legacyExtraFields();

  return <>
    <Card title="ABF grades" actions={<button type="button" className="btn-primary" onClick={() => setOpen(<GradeDialog data={data} onClose={close} />)}>＋ Add grade</button>}>
      <p className="hint">A grade is the family only, e.g. GL102. The film thickness is chosen per roll pair, so one family covers 27.5, 37.5, 40 um and so on.</p>
      <Table head={["Family", "Default ABF", "Default PET", "Lifetime profile", "Pairs", "Active", ""]}>{data.abf_grades.map((g) => {
        const prof = g.profile_id ? data.lifetime_profiles.find((p) => p.id === g.profile_id) : null;
        return <tr key={g.id}><td><strong>{String(g.name)}</strong></td><td className="num">{formatNumber(Number(g.abf_thickness_um), 1)} um</td><td className="num">{formatNumber(Number(g.pet_thickness_um), 2)} um</td>
          <td>{prof ? String(prof.name) : `default (${defaultName})`}</td><td className="num">{data.roll_pairs.filter((p) => p.grade_id === g.id).length}</td><td><Chip on={g.active !== false} /></td>
          <td className="row-actions"><button type="button" className="btn btn-sm" onClick={() => setOpen(<GradeDialog data={data} grade={g} onClose={close} />)}>Edit</button>{del("abf_grades", g, String(g.name))}</td></tr>;
      })}</Table>
    </Card>

    <Card title="Film widths">
      <div className="chip-row">{widths.map((w) => <span key={w} className="chip chip-neutral">{w} mm <button type="button" className="chip-x" title={`Remove ${w} mm`} onClick={() => void setWidths(widths.filter((x) => x !== w))}>×</button></span>)}</div>
      <div className="input-row" style={{ maxWidth: 260, marginTop: 10 }}><input type="number" min="1" step="1" placeholder="mm" aria-label="Film width in mm" value={width} onChange={(e) => setWidth(e.target.value)} />
        <button type="button" className="btn" onClick={() => {
          const v = parseFloat(width);
          if (!(v > 0)) return toast("error", "Enter a width in mm.");
          if (widths.includes(v)) return toast("error", `${v} mm is already in the list.`);
          setWidth(""); void setWidths([...widths, v].sort((a, b) => b - a));
        }}>Add</button></div>
    </Card>

    {([["projects", "Projects", "project"], ["buildups", "Build-ups", "build-up"]] as const).map(([coll, title, label]) =>
      <Card key={coll} title={title} actions={<button type="button" className="btn-primary" onClick={() => setOpen(<ListEntryDialog collection={coll} label={label} onClose={close} />)}>＋ Add</button>}>
        {(data[coll] as any[]).length ? <Table head={["Code", coll === "projects" ? "Name" : "", "Lots", "Active", ""]}>{(data[coll] as any[]).map((row) => <tr key={row.id}>
          <td><strong>{row.code}</strong></td><td>{row.name || ""}</td><td className="num">{data.substrate_lots.filter((l) => l[coll === "projects" ? "project_id" : "buildup_id"] === row.id).length}</td>
          <td><Chip on={row.active !== false} /></td><td className="row-actions"><button type="button" className="btn btn-sm" onClick={() => setOpen(<ListEntryDialog collection={coll} label={label} row={row} onClose={close} />)}>Edit</button>{del(coll, row, row.code)}</td></tr>)}</Table>
          : <div className="dempty"><strong>No {title.toLowerCase()} yet</strong><p>These fill the lot name: PROJECT-BUILDUP-YYMMDD-NN.</p></div>}
      </Card>)}

    <Card title="Lot fields" actions={<button type="button" className="btn-primary" onClick={() => setOpen(<LotFieldDialog onClose={close} />)}>＋ Add field</button>}>
      {fields.length ? <Table head={["Label", "Type", "Required", "Lots", "Active", ""]}>{fields.map((f) => <tr key={f.id}><td><strong>{f.label}</strong></td><td>{XF.TYPE_LABEL[f.type] || f.type}</td>
        <td>{f.required ? "Yes" : "No"}</td><td className="num">{store.lotFieldUsage(f.id).count}</td><td><Chip on={f.active !== false} /></td>
        <td className="row-actions"><button type="button" className="btn btn-sm" onClick={() => setOpen(<LotFieldDialog field={f} onClose={close} />)}>Edit</button>
          <button type="button" className="btn-ghost danger-text" aria-label={`Delete field ${f.label}`} onClick={() => {
            const usage = store.lotFieldUsage(f.id);
            if (usage.count) return setOpen(<Dialog title={`Cannot delete ${f.label}`} onClose={close}><p>"{f.label}" is still answered by {usage.text}. Hiding it keeps the answers readable on those lots. Delete is only for unused fields.</p></Dialog>);
            setOpen(<ReasonDialog title={`Delete field ${f.label}`} confirmLabel="Delete" danger onClose={close} message={`No lot answers "${f.label}". Deleting removes it for good; the audit log keeps a record. Why?`}
              onConfirm={async (reason) => { await run((s) => s.deleteLotField(f.id, reason)); toast("success", `${f.label} deleted.`); }} />);
          }}>Delete</button></td></tr>)}</Table>
        : <div className="dempty"><strong>No lot fields yet</strong><p>Lots then hold only the core fields. Add one and it is asked on every new lot.</p></div>}
    </Card>
  </>;
}

function ListEntryDialog({ collection, label, row, onClose }: { collection: "projects" | "buildups"; label: string; row?: any; onClose: () => void }) {
  const { run, toast } = useStore();
  const [f, setF] = useState({ code: row?.code ?? "", name: row?.name ?? "", active: row ? row.active !== false : true });
  return <Dialog title={`${row ? "Edit" : "Add"} ${label}`} submitLabel={row ? "Save" : "Add"} onClose={onClose} onSubmit={async () => {
    if (!f.code.trim()) return "Enter a code";
    const fields = { code: f.code.trim(), name: f.name.trim(), active: f.active };
    try { await run((s) => row ? s.updateListEntry(collection, { id: row.id, fields, reason: "Edited in Settings" }) : s.createListEntry(collection, fields)); }
    catch (e) { if (nothingChanged(e)) return; throw e; }
    toast("success", `${label} ${row ? "saved" : "added"}.`);
  }}>
    <Field label="Code" hint="Used in lot names. Letters, numbers and dashes."><input autoFocus placeholder="e.g. PRJ" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} /></Field>
    {collection === "projects" ? <Field label="Name"><input placeholder="Optional long name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field> : null}
    {row ? <label className="check"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Active <span className="hint">Hiding it keeps every lot that already uses it; it just leaves the pickers.</span></label> : null}
  </Dialog>;
}

function GradeDialog({ data, grade, onClose }: { data: AbfData; grade?: any; onClose: () => void }) {
  const { run, toast } = useStore();
  const settings = settingsObject(data);
  const defaultName = String(data.lifetime_profiles.find((p) => p.id === settings.default_profile_id)?.name ?? "none");
  const [f, setF] = useState({ name: grade?.name ?? "", abf: String(grade?.abf_thickness_um ?? settings.calc_abf_um ?? ""), pet: String(grade?.pet_thickness_um ?? settings.calc_pet_um ?? ""),
    profile: grade?.profile_id ?? "", active: grade ? grade.active !== false : true });
  return <Dialog title={grade ? `Edit grade ${grade.name}` : "Add ABF grade"} onClose={onClose} onSubmit={async () => {
    if (!f.name.trim()) return "Enter the grade family";
    if (!(parseFloat(f.abf) > 0) || !(parseFloat(f.pet) > 0)) return "Thicknesses must be positive";
    await run((s) => s.saveGrade({ grade_id: grade?.id ?? null, name: f.name.trim(), abf_thickness_um: parseFloat(f.abf), pet_thickness_um: parseFloat(f.pet), profile_id: f.profile || null, active: f.active }));
    toast("success", "Grade saved.");
  }}>
    <Field label="Family" hint="Family only - no thickness. That is set per roll pair."><input autoFocus placeholder="e.g. GL102" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
    <div className="form-row"><Field label="Default ABF (um)"><input type="number" min="0.1" step="0.1" value={f.abf} onChange={(e) => setF({ ...f, abf: e.target.value })} /></Field>
      <Field label="Default PET (um)"><input type="number" min="0.1" step="0.01" value={f.pet} onChange={(e) => setF({ ...f, pet: e.target.value })} /></Field></div>
    <Field label="Lifetime profile"><select value={f.profile} onChange={(e) => setF({ ...f, profile: e.target.value })}><option value="">Use the default ({defaultName})</option>
      {data.lifetime_profiles.filter((p) => p.is_official).map((p) => <option key={p.id} value={p.id}>{String(p.name)}</option>)}</select></Field>
    {grade ? <label className="check"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Active</label> : null}
  </Dialog>;
}

function LotFieldDialog({ field, onClose }: { field?: any; onClose: () => void }) {
  const { run, toast } = useStore();
  const XF = legacyExtraFields();
  const [f, setF] = useState({ label: field?.label ?? "", type: field?.type ?? XF.TYPES[0], required: !!field?.required, help: field?.help ?? "", unit: field?.unit ?? "",
    min: field?.min ?? "", max: field?.max ?? "", active: field ? field.active !== false : true });
  const [choices, setChoices] = useState<Array<{ id: string | null; label: string }>>(() => {
    const live = (field?.choices ?? []).filter((c: any) => c.active !== false).map((c: any) => ({ id: c.id, label: c.label }));
    return live.length ? live : [{ id: null, label: "" }];
  });
  const isChoice = f.type === "choice" || f.type === "multichoice";
  const def = () => ({ label: f.label.trim(), type: f.type, required: f.required, help: f.help.trim(), unit: f.unit.trim(), min: f.min === "" ? null : Number(f.min), max: f.max === "" ? null : Number(f.max),
    choiceLabels: choices.filter((c) => c.label.trim()).map((c) => ({ id: c.id, label: c.label.trim() })), active: f.active });
  return <Dialog title={field ? `Edit field ${field.label}` : "Add lot field"} submitLabel={field ? "Save" : "Add"} onClose={onClose} onSubmit={async () => {
    if (!f.label.trim()) return "Enter a label";
    const problem = XF.checkFieldDef(def());
    if (problem) return problem;
    try { await run((s) => s.saveLotField({ id: field?.id, version: field?.version, fields: def(), reason: "Edited in Settings" })); }
    catch (e) { if (nothingChanged(e)) return; throw e; }
    toast("success", field ? "Field saved." : "Field added to every lot dialog.");
  }}>
    <div className="form-row"><Field label="Label"><input autoFocus placeholder="e.g. Customer" value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} /></Field>
      <Field label="Type"><select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>{XF.TYPES.map((t: string) => <option key={t} value={t}>{XF.TYPE_LABEL[t]}</option>)}</select></Field></div>
    <label className="check"><input type="checkbox" checked={f.required} onChange={(e) => setF({ ...f, required: e.target.checked })} /> Required on every lot</label>
    <Field label="Help (optional)"><input placeholder="Optional hint under the field" value={f.help} onChange={(e) => setF({ ...f, help: e.target.value })} /></Field>
    {f.type === "number" ? <div className="form-row"><Field label="Unit (optional)"><input placeholder="e.g. mm" value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} /></Field>
      <Field label="Min (optional)"><input type="number" value={f.min} onChange={(e) => setF({ ...f, min: e.target.value })} /></Field>
      <Field label="Max (optional)"><input type="number" value={f.max} onChange={(e) => setF({ ...f, max: e.target.value })} /></Field></div> : null}
    {isChoice ? <div className="field"><span className="field-label">Choices</span>
      {choices.map((c, i) => <div key={i} className="input-row choice-row"><input placeholder="Choice label" aria-label={`Choice ${i + 1}`} value={c.label} onChange={(e) => setChoices(choices.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
        <button type="button" className="btn" title="Remove this choice" onClick={() => setChoices(choices.filter((_, j) => j !== i))}>×</button></div>)}
      <button type="button" className="btn" onClick={() => setChoices([...choices, { id: null, label: "" }])}>＋ Add choice</button>
      <span className="hint">One label per row. Renaming a row keeps the answers; removing one keeps old answers readable. Typing a removed label again restores it with its history.</span></div> : null}
    {field ? <label className="check"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Active <span className="hint">Hiding it keeps every answer already given; it just leaves the lot dialogs.</span></label> : null}
  </Dialog>;
}

/* ------------------------------------------------------------------ profiles */

function ProfilesTab({ data, setOpen, close }: Ctx) {
  const { run, toast } = useStore();
  const defaultId = settingsObject(data).default_profile_id;
  return <Card title="Lifetime profiles" actions={<button type="button" className="btn-primary" onClick={() => setOpen(<ProfileDialog onClose={close} />)}>＋ New profile</button>}>
    <p className="hint">Only a profile marked official can drive status. Profiles are versioned: a change creates a new profile, so past status never silently rewrites itself.</p>
    <Table head={["Profile", "Room", "Fridge", "Freezer", "Thaw", "Official", "Source", ""]}>{data.lifetime_profiles.map((p) => <tr key={p.id} className={p.superseded_by ? "period-voided" : ""}>
      <td><strong>{String(p.name)}</strong>{p.id === defaultId ? <span className="chip chip-ok">default</span> : null}{p.superseded_by ? <span className="chip chip-neutral">superseded</span> : null}</td>
      <td className="num">{formatNumber(Number(p.room_max_h), 1)} h</td><td className="num">{formatNumber(Number(p.fridge_max_h), 1)} h</td><td className="num">{formatNumber(Number(p.freezer_max_h), 0)} h</td>
      <td className="num">{formatNumber(Number(p.thaw_penalty_room_h), 0)} h</td><td><Chip on={!!p.is_official} yes="Official" no="Estimate" /></td><td className="hint">{String(p.source || "-")}</td>
      <td className="row-actions"><button type="button" className="btn btn-sm" onClick={() => setOpen(<ReasonDialog title={`${p.is_official ? "Withdraw " : "Make official: "}${p.name}`} confirmLabel="Save" onClose={close}
        message={p.is_official ? "Withdrawing means this profile can no longer drive status." : "An official profile drives the status shown everywhere. Say why this is now approved."}
        onConfirm={async (reason) => { await run((s) => s.setProfileOfficial(p.id, !p.is_official, reason)); toast("success", "Profile updated."); }} />)}>{p.is_official ? "Withdraw" : "Make official"}</button>
        {p.is_official && p.id !== defaultId ? <button type="button" className="btn btn-sm" onClick={() => setOpen(<ReasonDialog title={`Make ${p.name} the default`} confirmLabel="Set default" onClose={close}
          message="Every grade without its own profile will use this one. The status of those rolls changes immediately."
          onConfirm={async (reason) => { await run((s) => s.updateSettings({ default_profile_id: p.id }, reason)); toast("success", `${p.name} is now the default.`); }} />)}>Set default</button> : null}</td>
    </tr>)}</Table>
  </Card>;
}

function ProfileDialog({ onClose }: { onClose: () => void }) {
  const { run, toast } = useStore();
  const [f, setF] = useState({ name: "", room: "168", fridge: "2362.8", freezer: "21900", thaw: "4", source: "", official: false });
  return <Dialog title="New lifetime profile" submitLabel="Create" onClose={onClose} onSubmit={async () => {
    if (!f.name.trim()) return "Enter a name";
    if (!f.source.trim()) return "The source text is required";
    if (![f.room, f.fridge, f.freezer].every((v) => parseFloat(v) > 0)) return "All three maxima must be positive";
    await run((s) => s.saveProfile({ name: f.name.trim(), room_max_h: parseFloat(f.room), fridge_max_h: parseFloat(f.fridge), freezer_max_h: parseFloat(f.freezer),
      thaw_penalty_room_h: parseFloat(f.thaw) || 0, source: f.source.trim(), is_official: f.official }));
    toast("success", "Profile created.");
  }}>
    <Field label="Name"><input autoFocus placeholder="e.g. Supplier 2027" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
    <div className="form-row"><Field label="Room max (h)"><input type="number" min="0.1" step="0.1" value={f.room} onChange={(e) => setF({ ...f, room: e.target.value })} /></Field>
      <Field label="Fridge max (h)"><input type="number" min="0.1" step="0.1" value={f.fridge} onChange={(e) => setF({ ...f, fridge: e.target.value })} /></Field></div>
    <div className="form-row"><Field label="Freezer max (h)"><input type="number" min="0.1" step="1" value={f.freezer} onChange={(e) => setF({ ...f, freezer: e.target.value })} /></Field>
      <Field label="Thaw penalty (room h)"><input type="number" min="0" step="0.5" value={f.thaw} onChange={(e) => setF({ ...f, thaw: e.target.value })} /></Field></div>
    <Field label="Source (required)"><textarea rows={2} placeholder="Datasheet, report or model this comes from" value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })} /></Field>
    <label className="check"><input type="checkbox" checked={f.official} onChange={(e) => setF({ ...f, official: e.target.checked })} /> Mark as official straight away</label>
  </Dialog>;
}

/* ------------------------------------------------------------------ thresholds */

const NUMBER_SETTINGS: Array<[string, string, number]> = [
  ["status_warning_pct", "Warning at or below (%)", 0.5], ["status_critical_pct", "Critical at or below (%)", 0.5], ["low_length_warning_m", "Low length warning (m)", 0.5],
  ["min_usable_length_m", "Blocked below (m)", 0.5], ["max_room_h_per_thaw", "Max room hours per thaw (h)", 1], ["m_per_panel", "Metres per panel", 0.1], ["m_per_setup", "Metres per setup", 0.1],
  ["pet_target_tb_mm", "Edge Offset target T/B (mm)", 0.1], ["pet_target_lr_mm", "Edge Offset target L/R (mm)", 0.1], ["pet_default_tol_mm", "Edge Offset default tolerance (mm)", 0.1],
  ["pet_panel_width_mm", "Panel width (mm)", 1], ["pet_panel_height_mm", "Panel height (mm)", 1], ["calc_core_id_mm", "Calculator core ID (mm)", 0.1],
  ["calc_abf_um", "Calculator default ABF (um)", 0.1], ["calc_pet_um", "Calculator default PET (um)", 0.01]];
const FLAG_SETTINGS: Array<[string, string]> = [["pet_back_mirrored", "Back side: swap Left and Right before computing"], ["pet_derive_lr_from_width", "Derive the L/R target from the film width"],
  ["slots_enabled", "Use storage locations and slots"]];

function ThresholdsTab({ data, setOpen, close }: Ctx) {
  const { run, toast } = useStore();
  const settings = settingsObject(data);
  const [vals, setVals] = useState<Record<string, string | boolean>>(() => Object.fromEntries([
    ...NUMBER_SETTINGS.map(([k]) => [k, settings[k] === undefined || settings[k] === null ? "" : String(settings[k])]), ...FLAG_SETTINGS.map(([k]) => [k, !!settings[k]])]));
  const [err, setErr] = useState("");
  return <Card title="Thresholds and defaults">
    <p className="hint">Changing a threshold changes the status shown everywhere at once. Length factors apply to new usage runs; past runs keep the factors stored on them.</p>
    <div className="settings-grid">{NUMBER_SETTINGS.map(([k, label, step]) => <Field key={k} label={label}><input type="number" step={step} value={String(vals[k])} onChange={(e) => setVals({ ...vals, [k]: e.target.value })} /></Field>)}</div>
    <div className="settings-flags">{FLAG_SETTINGS.map(([k, label]) => <label key={k} className="check"><input type="checkbox" checked={!!vals[k]} onChange={(e) => setVals({ ...vals, [k]: e.target.checked })} /> {label}</label>)}</div>
    {err ? <div className="form-error" role="alert">{err}</div> : null}
    <button type="button" className="btn-primary" onClick={() => {
      setErr("");
      const changes: Record<string, number | boolean> = {};
      for (const [k] of NUMBER_SETTINGS) { const v = parseFloat(String(vals[k])); if (!Number.isFinite(v)) return setErr(`Enter a number for "${k}"`); changes[k] = v; }
      for (const [k] of FLAG_SETTINGS) changes[k] = !!vals[k];
      if ((changes.status_critical_pct as number) > (changes.status_warning_pct as number)) return setErr("Critical % must be at or below Warning %");
      setOpen(<ReasonDialog title="Save settings" confirmLabel="Save" onClose={close} message="Settings changes are audited. Why is this change being made?"
        onConfirm={async (reason) => { await run((s) => s.updateSettings(changes, reason)); toast("success", "Settings saved."); }} />);
    }}>Save settings</button>
  </Card>;
}

/* ------------------------------------------------------------------ locations */

function LocationsTab({ data, setOpen, close }: Ctx) {
  const { run, store, toast } = useStore();
  return <Card title="Storage locations" actions={<button type="button" className="btn-primary" onClick={() => setOpen(<LocationDialog onClose={close} />)}>＋ Add location</button>}>
    {data.locations.length ? <Table head={["Name", "Condition", "Grid", "Slots", "Used", "Active", ""]}>{data.locations.map((loc) => {
      const rows = Number(loc.rows), cols = Number(loc.cols);
      return <tr key={loc.id}><td><strong>{String(loc.name)}</strong></td><td>{CONDITION_LABEL[String(loc.condition)] ?? String(loc.condition)}</td><td className="num">{rows} x {cols}</td><td className="num">{rows * cols}</td>
        <td className="num">{data.roll_pairs.filter((p) => !p.archived && p.location_id === loc.id && p.slot_no).length}</td><td><Chip on={loc.active !== false} /></td>
        <td className="row-actions"><button type="button" className="btn btn-sm" onClick={() => setOpen(<LocationDialog loc={loc} onClose={close} />)}>Edit</button>
          <button type="button" className="btn-ghost danger-text" aria-label={`Delete ${loc.name}`} onClick={() => {
            const usage = store.entryUsage("locations", loc.id);
            if (usage.count) return setOpen(<Dialog title={`Cannot delete ${loc.name}`} onClose={close}><p>{String(loc.name)} is still used by {usage.text}. Hide it instead: Edit, then untick Active.</p></Dialog>);
            setOpen(<ReasonDialog title={`Delete ${loc.name}`} confirmLabel="Delete" danger onClose={close} message={`${loc.name} is not used anywhere. Deleting removes it for good; the audit log keeps a record. Why?`}
              onConfirm={async (reason) => { await run((s) => s.deleteListEntry("locations", loc.id, reason)); toast("success", `${loc.name} deleted.`); }} />);
          }}>Delete</button></td></tr>;
    })}</Table> : <div className="dempty"><strong>No storage location yet</strong><p>A location is a fridge or freezer with a grid of slots.</p></div>}
  </Card>;
}

function LocationDialog({ loc, onClose }: { loc?: any; onClose: () => void }) {
  const { run, toast } = useStore();
  const [f, setF] = useState({ name: loc?.name ?? "", cond: loc?.condition ?? CONDITIONS[0], rows: String(loc?.rows ?? 4), cols: String(loc?.cols ?? 4), active: loc ? loc.active !== false : true });
  return <Dialog title={loc ? `Edit ${loc.name}` : "Add storage location"} onClose={onClose} onSubmit={async () => {
    if (!f.name.trim()) return "Enter a name";
    if (!(parseInt(f.rows, 10) > 0) || !(parseInt(f.cols, 10) > 0)) return "Rows and columns must be at least 1";
    await run((s) => s.saveLocation({ location_id: loc?.id ?? null, name: f.name.trim(), condition: f.cond, rows: parseInt(f.rows, 10), cols: parseInt(f.cols, 10), active: f.active }));
    toast("success", "Location saved.");
  }}>
    <Field label="Name"><input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
    <Field label="Condition"><select value={f.cond} onChange={(e) => setF({ ...f, cond: e.target.value })}>{CONDITIONS.map((c) => <option key={c} value={c}>{CONDITION_LABEL[c]}</option>)}</select></Field>
    <div className="form-row"><Field label="Rows"><input type="number" min="1" step="1" value={f.rows} onChange={(e) => setF({ ...f, rows: e.target.value })} /></Field>
      <Field label="Columns"><input type="number" min="1" step="1" value={f.cols} onChange={(e) => setF({ ...f, cols: e.target.value })} /></Field></div>
    {loc ? <label className="check"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Active</label> : null}
  </Dialog>;
}

/* ------------------------------------------------------------------ health */

type Issue = { severity: "error" | "warning" | "info"; text: string; where: string; href?: string };

/** Everything that looks wrong in the data, read-only (legacy collectIssues). */
export function collectIssues(data: AbfData, now = Date.now()): Issue[] {
  const settings = settingsObject(data);
  const issues: Issue[] = [];
  const add = (severity: Issue["severity"], text: string, where: string, href?: string) => issues.push({ severity, text, where, href });
  const pairIds = new Set(data.roll_pairs.map((p) => p.id)), rollIds = new Set(data.rolls.map((r) => r.id)), lotIds = new Set(data.substrate_lots.map((l) => l.id));
  for (const r of data.rolls) if (!pairIds.has(String(r.pair_id))) add("error", "Roll belongs to a pair that no longer exists", r.id);
  for (const p of data.condition_periods) if (!rollIds.has(String(p.roll_id))) add("error", "Condition period points at a missing roll", String(p.roll_id));
  for (const m of data.length_measurements) if (!rollIds.has(String(m.roll_id))) add("error", "Measurement points at a missing roll", String(m.roll_id));
  for (const r of data.usage_runs) { if (!pairIds.has(String(r.pair_id))) add("error", "Usage run points at a missing pair", String(r.pair_id)); if (!lotIds.has(String(r.lot_id))) add("error", "Usage run points at a missing lot", String(r.lot_id)); }
  for (const v of data.pet2edge_values) if (!lotIds.has(String(v.lot_id))) add("error", "Edge Offset value points at a missing lot", String(v.lot_id));
  for (const pair of data.roll_pairs) {
    const href = shellHash("roll_pairs", pair.id);
    const rolls = data.rolls.filter((r) => r.pair_id === pair.id);
    if (!rolls.length) { add("warning", "Pair has no rolls", pair.id, href); continue; }
    if (!data.abf_grades.some((g) => g.id === pair.grade_id)) add("error", "Pair uses an ABF grade that no longer exists", pair.id, href);
    for (const roll of rolls) {
      const periods = data.condition_periods.filter((p) => p.roll_id === roll.id && !p.voided);
      const open = periods.filter((p) => p.end_ts === null);
      if (!pair.archived && !open.length) add("error", "Roll has no open period, so its floor life has stopped", `${roll.id} (${roll.supplier_lot_no})`, href);
      if (open.length > 1) add("error", `Roll has ${open.length} open periods at once`, roll.id, href);
      if (pair.archived && open.length) add("warning", "Archived roll still has an open period", roll.id, href);
      const closed = periods.filter((p) => p.end_ts).sort((a, b) => (String(a.start_ts) < String(b.start_ts) ? -1 : 1));
      for (let i = 0; i + 1 < closed.length; i++) {
        if (String(closed[i + 1].start_ts) > String(closed[i].end_ts)) add("warning", `Gap in the history: ${formatTs(closed[i].end_ts as string)} to ${formatTs(closed[i + 1].start_ts as string)}`, roll.id, href);
        else if (String(closed[i + 1].start_ts) < String(closed[i].end_ts)) add("warning", `Overlapping periods around ${formatTs(closed[i].end_ts as string)}`, roll.id, href);
      }
      for (const p of periods) {
        if (p.end_ts && String(p.end_ts) < String(p.start_ts)) add("error", "Period ends before it starts", roll.id, href);
        if (new Date(String(p.start_ts)).getTime() > now) add("warning", "Period starts in the future", roll.id, href);
      }
      const len = remainingLengthM({ initial_length_m: roll.initial_length_m, measurements: data.length_measurements.filter((m) => m.roll_id === roll.id),
        runs: data.usage_runs.filter((r) => r.pair_id === pair.id), position: roll.position, settings });
      if (len.is_negative) add("error", `Negative remaining length (${formatNumber(len.raw_m, 2)} m), shown as 0 m`, `${roll.id} (${roll.supplier_lot_no})`, href);
      else if (!pair.archived && len.is_low) add("info", `Low length: ${formatMetres(len.remaining_m)} left`, roll.id, href);
    }
    if (pair.slot_no) {
      const loc = data.locations.find((l) => l.id === pair.location_id);
      if (!loc) add("error", "Pair sits in a slot of a location that no longer exists", pair.id, href);
      else {
        if (Number(pair.slot_no) > Number(loc.rows) * Number(loc.cols)) add("error", `Slot ${pair.slot_no} is outside ${loc.name}`, pair.id, href);
        const clash = data.roll_pairs.find((p) => p.id !== pair.id && !p.archived && p.location_id === pair.location_id && p.slot_no === pair.slot_no);
        if (clash) add("error", `Slot ${pair.slot_no} in ${loc.name} is shared with ${clash.id}`, pair.id, href);
        if (pair.archived) add("warning", "Archived pair still holds a slot", pair.id, href);
      }
    }
  }
  for (const lot of data.substrate_lots) {
    const href = shellHash("substrate_lots", lot.id);
    if (!lot.archived && !data.usage_runs.some((r) => !r.voided && r.lot_id === lot.id)) add("info", "Lot has no usage run yet", String(lot.name), href);
    if (lot.legacy_name && !lot.project_id) add("info", "Imported lot has no project or build-up set", String(lot.name), href);
    const values = data.pet2edge_values.filter((v) => !v.voided && v.lot_id === lot.id);
    for (const stage of ["dummy", "output"]) { const n = values.filter((v) => v.stage === stage).length; if (n > 0 && n < 16) add("warning", `Edge Offset ${stage} stage has only ${n} of 16 values`, String(lot.name), href); }
  }
  for (const g of data.abf_grades) {
    if (!g.profile_id) continue;
    const prof = data.lifetime_profiles.find((p) => p.id === g.profile_id);
    if (!prof) add("error", "Grade points at a lifetime profile that no longer exists", String(g.name));
    else if (!prof.is_official) add("error", `Grade uses "${prof.name}", which is not official`, String(g.name));
  }
  if (!data.lifetime_profiles.some((p) => p.id === settings.default_profile_id)) add("error", "The default lifetime profile is missing", "Settings");
  const order = { error: 0, warning: 1, info: 2 };
  return issues.sort((a, b) => order[a.severity] - order[b.severity]);
}

function HealthTab({ data }: { data: AbfData }) {
  const issues = collectIssues(data);
  const n = (s: Issue["severity"]) => issues.filter((i) => i.severity === s).length;
  return <Card title="Data health">
    <p className="hint">{issues.length ? `Found ${n("error")} problem(s), ${n("warning")} warning(s) and ${n("info")} note(s). Nothing is changed here - open the record and correct it with a reason.` : "No problems found."}</p>
    {issues.length ? <Table head={["", "What", "Where", ""]}>{issues.map((i, k) => <tr key={k}>
      <td><span className={`chip chip-${i.severity === "error" ? "expired" : i.severity === "warning" ? "warning" : "neutral"}`}>{i.severity === "error" ? "Problem" : i.severity === "warning" ? "Warning" : "Note"}</span></td>
      <td>{i.text}</td><td className="hint">{i.where}</td><td>{i.href ? <a className="btn btn-sm" href={i.href}>Open</a> : null}</td></tr>)}</Table>
      : <div className="dempty"><strong>Everything checks out</strong><p>No broken references, no gaps or overlaps, no negative lengths.</p></div>}
  </Card>;
}

/* ------------------------------------------------------------------ import / export */

function ImportTab({ data, setOpen, close }: Ctx) {
  const { run, store, toast, replaceAll } = useStore();
  const [parsed, setParsed] = useState<any>(null);
  const [mapping, setMapping] = useState<any[]>([]);
  const [built, setBuilt] = useState<any>(null);
  const [err, setErr] = useState("");
  const X = legacyExporter(), I = legacyImporter();
  const preview = (p: any, map: any[]) => setBuilt(I.buildPlan(p, data, map, { user_id: store.status().currentUserId }));
  const exportKeys = (keys: string[] | null) => {
    try { const out = keys ? X.exportTables(keys) : X.exportAll(); toast("success", `Downloaded ${out.sheets} table(s) as ${String(out.format).toUpperCase()}.`); }
    catch (e) { toast("error", `Export failed: ${(e as Error).message}`); }
  };
  const r = built?.report;
  const problems: string[] = r ? [...r.penalty_fallback.map((t: string) => `Thaw penalty attached to the next period: ${t}`), ...r.penalty_orphan.map((t: string) => `Thaw penalty attached to the closing period: ${t}`), ...r.warnings] : [];
  return <>
    <Card title="Import from the old tool">
      <p className="hint">Pick the "Backup All" CSV the old ABF Live Tracker writes. You get a report first and nothing is written until you confirm. Running the same file twice cannot duplicate anything: every old ID is remembered.</p>
      <Field label="Backup CSV"><input type="file" accept=".csv,text/csv" onChange={(e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onerror = () => toast("error", "That file could not be read.");
        reader.onload = () => {
          try { const p = I.parse(String(reader.result)); const map = I.gradeMapping(p); setErr(""); setParsed(p); setMapping(map); preview(p, map); }
          catch (ex) { setErr((ex as Error).message); setParsed(null); setBuilt(null); }
        };
        reader.readAsText(file);
      }} /></Field>
      {err ? <div className="form-error" role="alert">{err}</div> : null}
      {parsed ? <>
        <h3>Grade mapping</h3><p className="hint">Each legacy spelling becomes a grade family plus a film thickness on the pair. Correct anything that looks wrong, then refresh the report.</p>
        <Table head={["Legacy name", "Family", "ABF thickness (um)", "Rolls"]}>{mapping.map((m, i) => <tr key={m.legacy}><td><strong>{m.legacy}</strong></td>
          <td><input className="map-input" aria-label={`Family for ${m.legacy}`} value={m.family} onChange={(e) => setMapping(mapping.map((x, j) => (j === i ? { ...x, family: e.target.value.trim() } : x)))} /></td>
          <td><input className="map-input" type="number" step="0.1" min="0.1" aria-label={`ABF thickness for ${m.legacy}`} value={m.abf_um} onChange={(e) => setMapping(mapping.map((x, j) => (j === i ? { ...x, abf_um: parseFloat(e.target.value) } : x)))} /></td>
          <td className="num">{m.rolls}</td></tr>)}</Table>
        <button type="button" className="btn" style={{ marginTop: 12 }} onClick={() => preview(parsed, mapping)}>⟲ Refresh report</button>
      </> : null}
      {r ? <>
        <h3>What the import would create</h3>
        <Table head={["", ""]}>{([["Roll pairs", `${r.pairs}${r.repaired ? `  (${r.repaired} re-paired)` : ""}`], ["Rolls", r.rolls], ["Legacy singles", r.legacy_singles], ["Condition periods", r.periods],
          ["Thaw penalties", r.thaw_penalties], ["Substrate lots", r.lots], ["Usage runs", `${r.runs}${r.merged_links ? `  (${r.merged_links} duplicate links merged)` : ""}`], ["Legacy length corrections", r.corrections],
          ["Edge Offset values", r.pet2edge_values], ["New ABF grades", r.grades_new.join(", ") || "none"], ["Already imported, skipped", r.skipped_existing.length]] as Array<[string, unknown]>).map(([k, v]) =>
          <tr key={k}><td>{k}</td><td className="num"><strong>{String(v)}</strong></td></tr>)}</Table>
        <h3>{problems.length} thing(s) to be aware of</h3>
        {problems.length ? <div className="p2e-fails">{problems.slice(0, 60).map((t, i) => <div key={i} className="p2e-fail">{t}</div>)}</div> : <p className="hint">Nothing unusual was found.</p>}
        {problems.length > 60 ? <p className="hint">...and {problems.length - 60} more.</p> : null}
        <p className="hint">Anomalies are imported exactly as they are and can be corrected afterwards, with a reason, from the pair and lot pages.</p>
        <button type="button" className="btn-primary" onClick={() => setOpen(<Dialog title="Write the import?" submitLabel="Import now" onClose={close} onSubmit={async () => {
          const counts = await run((s) => s.applyImport(built.plan, r));
          toast("success", `Imported ${counts.roll_pairs} pairs and ${counts.condition_periods} periods.`);
          setParsed(null); setBuilt(null);
        }}><p>This adds {r.pairs} pairs, {r.periods} periods, {r.lots} lots and {r.runs} usage runs to the data.</p></Dialog>)}>✓ Confirm and import</button>
      </> : null}
    </Card>

    <Card title="Export">
      <p className="hint">Exports are written as CSV, which Excel opens directly.</p>
      <div className="head-actions">{([["pairs", "Pairs"], ["history", "History"], ["lots", "Lots"], ["usage", "Usage"], ["measurements", "Measurements"], ["pet2edge", "Edge Offset"], ["audit", "Audit log"]] as const).map(([k, l]) =>
        <button key={k} type="button" className="btn" onClick={() => exportKeys([k])}>⭳ {l}</button>)}</div>
      <div style={{ marginTop: 12 }}><button type="button" className="btn-primary" onClick={() => exportKeys(null)}>⭳ Export everything</button></div>
    </Card>

    <Card title="Load a JSON file (replaces all data)">
      <p className="hint">Use this once to fill the SharePoint lists from <span className="mono">abf_data.json</span> (the HTML app's data file), or to put back a copy downloaded below. Everything currently stored is replaced by the file.</p>
      <Field label="Data file (.json)"><input type="file" accept=".json,application/json" onChange={(e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const p = store._pure;
            const next = p.migrate(p.validateAndFill(JSON.parse(String(reader.result))));
            const n = (k: string) => (next[k] ?? []).length;
            setOpen(<Dialog title="Replace all data?" submitLabel="Replace all data" danger onClose={close} onSubmit={async () => {
              await replaceAll(next); toast("success", "Data loaded from the file.");
            }}><p>The file holds {n("roll_pairs")} pairs, {n("substrate_lots")} lots, {n("usage_runs")} usage runs, {n("pet2edge_values")} Edge Offset values and {n("audit_log")} audit entries.
              Everything currently stored ({data.roll_pairs.length} pairs, {data.substrate_lots.length} lots) is replaced.</p></Dialog>);
          } catch (ex) { toast("error", `That file could not be read: ${(ex as Error).message}`); }
        };
        reader.readAsText(file);
        e.target.value = "";
      }} /></Field>
    </Card>

    <Card title="Download a copy of all data">
      <p className="hint">The whole dataset as one JSON file, the same format the HTML app used. SharePoint keeps its own version history of every list item.</p>
      <button type="button" className="btn" onClick={() => {
        download(JSON.stringify(data, null, 2), `abf_data_${new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Vienna" }).format(new Date())}.json`, "application/json");
        toast("success", "Copy downloaded.");
      }}>⭳ Download JSON</button>
    </Card>
  </>;
}

/* ------------------------------------------------------------------ audit */

const shortValue = (v: unknown) => { if (v === null || v === undefined) return "-"; const s = typeof v === "string" ? v : JSON.stringify(v); return s.length > 40 ? `${s.slice(0, 39)}…` : s; };

function AuditTab({ data }: { data: AbfData }) {
  const { store } = useStore();
  const [q, setQ] = useState("");
  const query = q.trim().toLowerCase();
  const entries = data.audit_log.slice().reverse().filter((e) => {
    if (!query) return true;
    const user = data.users.find((u) => u.id === e.user_id);
    return [e.entity, e.entity_id, e.action, e.field, e.reason, user?.name, e.old_value, e.new_value].map((v) => (v === null || v === undefined ? "" : String(v))).join(" ").toLowerCase().includes(query);
  }).slice(0, 300);
  return <Card title="Audit log" actions={<input type="search" className="audit-filter" aria-label="Filter the audit log" placeholder="Filter by entity, ID, field, user or reason" value={q} onChange={(e) => setQ(e.target.value)} />}>
    <p className="hint">{data.audit_log.length} entries. Newest first, 300 shown at a time.</p>
    {entries.length ? <Table head={["When", "User", "Entity", "Action", "Field", "Old -> new", "Reason"]}>{entries.map((e) => <tr key={e.id}><td>{formatTs(e.ts)}</td><td>{store.userDisplayName(e.user_id)}</td>
      <td><strong>{e.entity}</strong><div className="hint">{String(e.entity_id ?? "")}</div></td><td>{e.action}</td><td>{String(e.field ?? "-")}</td><td className="hint">{shortValue(e.old_value)} → {shortValue(e.new_value)}</td><td>{String(e.reason ?? "")}</td></tr>)}</Table>
      : <div className="dempty"><strong>Nothing matches</strong><p>{data.audit_log.length ? "Clear the filter to see all entries." : "The audit log fills as soon as data changes."}</p></div>}
  </Card>;
}

/* ------------------------------------------------------------------ admin */

function AdminTab({ data, setOpen, close }: Ctx) {
  const { run, toast } = useStore();
  const [days, setDays] = useState("365");
  const archived = data.roll_pairs.filter((p) => p.archived).length;
  return <>
    <Card title="Who can change settings">
      <p className="hint">There is no PIN in this version. Administrators are the users with "Administrator" ticked under Users, matched to their Microsoft sign-in by email. At least one active administrator must remain.</p>
    </Card>
    <VersionsCard data={data} setOpen={setOpen} close={close} />
    <Card title="Start fresh (for go-live)">
      <p className="hint">Removes every roll pair, roll, condition period, substrate lot, usage run, measurement, Edge Offset value and the audit log, so the test data is gone.
        Keeps users, settings, lifetime profiles, grades, projects, build-ups, locations and lot fields. Download a copy first (Import / export) if you may need the test data again.</p>
      <button type="button" className="btn-danger" onClick={() => setOpen(<StartFreshDialog data={data} onClose={close} />)}>Start fresh…</button>
    </Card>
    <Card title="Purge archived pairs">
      <p className="hint">{archived} archived pair(s). Purging deletes them and their rolls, periods, usage runs and measurements for good. This is the only delete in the app; the audit entry stays.</p>
      <Field label="Older than (days)"><input type="number" min="0" step="1" style={{ maxWidth: 200 }} value={days} onChange={(e) => setDays(e.target.value)} /></Field>
      <button type="button" className="btn-danger" onClick={() => {
        const d = parseInt(days, 10);
        if (!(d >= 0)) return toast("error", "Enter a number of days.");
        setOpen(<ReasonDialog title="Purge archived pairs" confirmLabel="Purge for good" danger onClose={close}
          message={`This permanently deletes archived pairs older than ${d} days, with all their history. It cannot be undone. The reason is recorded in the audit log.`}
          onConfirm={async (reason) => { const c = await run((s) => s.purgeArchived(d, reason)); toast("success", `Purged ${c.pairs} pair(s), ${c.rolls} roll(s) and ${c.periods} period(s).`); }} />);
      }}>Purge</button>
    </Card>
  </>;
}

/** JSON mode keeps the last 10 saves; an Admin can put one back (as a new save, so it can be undone the same way). */
function VersionsCard({ data, setOpen, close }: Pick<Ctx, "data" | "setOpen" | "close">) {
  const { dataService, replaceAll, toast } = useStore();
  const [list, setList] = useState<DataVersion[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!dataService.versions) return;
    dataService.versions().then(setList, (e: unknown) => setErr(e instanceof Error ? e.message : String(e)));
  }, [dataService, data.revision]);
  if (!dataService.versions || !dataService.loadVersion) return null;
  const older = (list ?? []).filter((v) => v.revision !== data.revision);
  const who = (id: string | null) => (id && data.users.find((u) => u.id === id)?.name) || id || "";
  return <Card title="Earlier versions">
    <p className="hint">The last 10 saves are kept. Restoring one puts it back as a new save; the current data stays in this list, so a restore can be undone.</p>
    {err ? <p className="error">{err}</p> : null}
    {list === null && !err ? <p className="hint">Loading…</p> : null}
    {list && !older.length ? <p className="hint">No earlier versions yet.</p> : null}
    {older.length ? <Table head={["Revision", "Saved", "By", ""]}>{older.map((v) => <tr key={v.revision}><td>{v.revision}</td><td>{formatTs(v.saved_ts)}</td><td>{who(v.saved_by)}</td>
      <td><button type="button" className="btn btn-sm" onClick={() => setOpen(<Dialog title={`Restore revision ${v.revision}`} submitLabel="Restore" danger onClose={close} onSubmit={async () => {
        const old = await dataService.loadVersion!(v.revision);
        if (!old) return "That version is no longer there.";
        await replaceAll(old); toast("success", `Revision ${v.revision} restored.`);
      }}><p>The data goes back to how it was on {formatTs(v.saved_ts)}. Everything changed after that is replaced (it stays in this list).</p></Dialog>)}>Restore</button></td></tr>)}</Table> : null}
  </Card>;
}

function StartFreshDialog({ data, onClose }: { data: AbfData; onClose: () => void }) {
  const { replaceAll, toast } = useStore();
  const [typed, setTyped] = useState("");
  return <Dialog title="Start fresh" submitLabel="Remove all test data" danger onClose={onClose} onSubmit={async () => {
    if (typed.trim().toUpperCase() !== "START FRESH") return 'Type START FRESH to confirm';
    await replaceAll({ ...data, roll_pairs: [], rolls: [], condition_periods: [], substrate_lots: [], usage_runs: [], length_measurements: [], pet2edge_values: [], audit_log: [], legacy_id_map: [] });
    toast("success", "Test data removed. The lists, users and settings are kept.");
  }}>
    <p>This removes {data.roll_pairs.length} pairs, {data.substrate_lots.length} lots and {data.audit_log.length} audit entries for good. It cannot be undone in the app.</p>
    <Field label='Type "START FRESH" to confirm'><input autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} /></Field>
  </Dialog>;
}
