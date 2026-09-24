import csv
import json
import datetime
import re

def parse_grade(name):
    """Split a legacy material type into family and ABF thickness (schema 2).
    "ABF-GL102_37.5um" -> ("GL102", 37.5);  "GXT62-27.5" -> ("GXT62", 27.5)."""
    t = re.sub(r'^ABF[-_\s]*', '', name or '').strip()
    # A trailing number is a thickness only with a unit or a separator;
    # "GL999" is a family name, not 999 um.
    m = (re.match(r'^(.+?)[-_\s]*([0-9]+(?:\.[0-9]+)?)\s*(?:um|\u00b5m)$', t, re.I)
         or re.match(r'^(.+?)[-_\s]+([0-9]+(?:\.[0-9]+)?)$', t))
    if not m or not m.group(1):
        return (t or 'Unknown'), None
    return re.sub(r'[-_\s]+$', '', m.group(1)), float(m.group(2))


def parse_csv():
    # We will read ABF_Complete_Backup_2026-09-17.csv
    try:
        with open('ABF_Complete_Backup_2026-09-17.csv', 'r', encoding='utf-8-sig') as f:
            lines = f.readlines()
    except Exception as e:
        print(f"Error reading CSV: {e}")
        return
    
    materials = []
    headers = []
    mode = None
    
    csv_reader = csv.reader(lines)
    for row in csv_reader:
        if not row: continue
        line_str = row[0]
        if line_str.startswith('===SECTION:'):
            mode = line_str.replace('===SECTION:', '').replace('===', '').strip()
            headers = []
            continue
            
        if not headers:
            headers = row
        elif mode == 'MATERIALS':
            obj = {}
            for idx, h in enumerate(headers):
                if idx < len(row):
                    obj[h] = row[idx]
                else:
                    obj[h] = ""
            materials.append(obj)
            
    # Group by ID
    rolls_map = {}
    for m in materials:
        rid = m.get('ID')
        if not rid: continue
        if rid not in rolls_map:
            rolls_map[rid] = {'meta': m, 'periods': []}
        rolls_map[rid]['periods'].append(m)
        
    # Spec 13/19.5: re-pair the pairs the old importer lost. Match on material
    # type + createdAt + one A-lot and one B-lot; the rest of the lot number may
    # differ (e.g. 6123-316-A38 / 6123-316-B39).
    def ab_letter(lot):
        m = re.search(r'-([AB])\d+$', lot or '')
        return m.group(1) if m else None

    buckets = {}
    for rid, rd in rolls_map.items():
        if rd['meta'].get('Paired Batch ID'):
            continue
        key = (rd['meta'].get('Material Type'), rd['meta'].get('Created At'))
        buckets.setdefault(key, []).append(rid)

    repaired = 0
    for key, ids in buckets.items():
        tops = [i for i in ids if ab_letter(rolls_map[i]['meta'].get('LOT No')) == 'A']
        bots = [i for i in ids if ab_letter(rolls_map[i]['meta'].get('LOT No')) == 'B']
        while tops and bots:
            t, b = tops.pop(0), bots.pop(0)
            rolls_map[t]['meta']['Paired Batch ID'] = b
            rolls_map[b]['meta']['Paired Batch ID'] = t
            rolls_map[t]['meta']['Roll Position'] = 'top'
            rolls_map[b]['meta']['Roll Position'] = 'bottom'
            repaired += 1
    print(f"re-paired {repaired} legacy pairs")

    paired_ids = set()
    pairs = []
    rolls_out = []
    periods_out = []
    # Spec 3: NN runs per Vienna day, so two pairs made on different days are
    # both -01. A single global counter gave ABF-260110-05 for the only pair
    # ever made on 10.01.2026.
    seq_by_date = {}
    grade_map = {}

    def next_pair_id(date_str):
        seq_by_date[date_str] = seq_by_date.get(date_str, 0) + 1
        return f"ABF-{date_str}-{seq_by_date[date_str]:02d}"
    
    for rid, roll_data in rolls_map.items():
        meta = roll_data['meta']
        paired_id = meta.get('Paired Batch ID', '')
        
        pos_str = meta.get('Roll Position', '').lower()
        position = 'T' if pos_str == 'top' else ('B' if pos_str == 'bottom' else 'S')
        
        pair_id = None
        if paired_id:
            combined = "::".join(sorted([rid, paired_id]))
            if combined not in paired_ids:
                paired_ids.add(combined)
                start_ts_ms = meta.get('Record Start Time')
                start_ts_ms = int(start_ts_ms) if start_ts_ms else int(datetime.datetime.now().timestamp() * 1000)
                dt = datetime.datetime.fromtimestamp(start_ts_ms / 1000.0, datetime.timezone.utc)
                date_str = dt.strftime('%y%m%d')
                pair_id = next_pair_id(date_str)
                
                family, abf_um = parse_grade(meta.get('Material Type', 'Unknown'))
                grade_id = 'grade_' + re.sub(r'[^a-z0-9]+', '_', family.lower())
                if grade_id not in grade_map:
                    grade_map[grade_id] = {"id": grade_id, "name": family, "profile_id": None,
                                            "abf_thickness_um": 20, "pet_thickness_um": 52.33,
                                            "active": True}
                    
                archived = str(meta.get('Archived', '')).lower() == 'true'
                width = 488
                try: width = int(meta.get('Film Width', '488'))
                except: pass
                
                pairs.append({
                    "id": pair_id,
                    "grade_id": grade_id,
                    "film_width_mm": width,
                    "abf_thickness_um": abf_um if abf_um else 20,
                    "pet_thickness_um": 52.33,
                    "archived": archived,
                    "version": 1
                })
                
                roll_data['assignedPairId'] = pair_id
                if paired_id in rolls_map:
                    rolls_map[paired_id]['assignedPairId'] = pair_id
            else:
                pair_id = roll_data.get('assignedPairId')
        else:
            start_ts_ms = meta.get('Record Start Time')
            start_ts_ms = int(start_ts_ms) if start_ts_ms else int(datetime.datetime.now().timestamp() * 1000)
            dt = datetime.datetime.fromtimestamp(start_ts_ms / 1000.0, datetime.timezone.utc)
            date_str = dt.strftime('%y%m%d')
            pair_id = next_pair_id(date_str)
            
            family, abf_um = parse_grade(meta.get('Material Type', 'Unknown'))
            grade_id = 'grade_' + re.sub(r'[^a-z0-9]+', '_', family.lower())
            if grade_id not in grade_map:
                grade_map[grade_id] = {"id": grade_id, "name": family, "profile_id": None,
                                        "abf_thickness_um": 20, "pet_thickness_um": 52.33,
                                        "active": True}
                
            archived = str(meta.get('Archived', '')).lower() == 'true'
            width = 488
            try: width = int(meta.get('Film Width', '488'))
            except: pass
            
            pairs.append({
                "id": pair_id,
                "grade_id": grade_id,
                "film_width_mm": width,
                "abf_thickness_um": abf_um if abf_um else 20,
                "pet_thickness_um": 52.33,
                "archived": archived,
                "version": 1
            })
            roll_data['assignedPairId'] = pair_id
            
        if not pair_id: continue
        
        new_roll_id = f"{pair_id}-{position}"
        init_len = 50.0
        try: init_len = float(meta.get('Initial Length', '50.0'))
        except: pass
        
        rolls_out.append({
            "id": new_roll_id,
            "pair_id": pair_id,
            "position": position,
            "supplier_lot_no": meta.get('LOT No', ''),
            "initial_length_m": init_len,
            "version": 1
        })
        
        sorted_periods = sorted(roll_data['periods'], key=lambda x: int(x.get('Record Index', '0')))
        current_period = None
        
        for p in sorted_periods:
            if str(p.get('Record Is Penalty', '')).lower() == 'true':
                if current_period:
                    current_period['thaw_penalty'] = current_period.get('thaw_penalty', 0) + 1
            else:
                p_start = p.get('Record Start Time')
                if not p_start: continue
                p_start = int(p_start)
                start_iso = datetime.datetime.fromtimestamp(p_start / 1000.0, datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.000Z')
                
                end_iso = None
                p_end = p.get('Record End Time')
                if p_end:
                    end_iso = datetime.datetime.fromtimestamp(int(p_end) / 1000.0, datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.000Z')
                    
                cond = p.get('Record Env Key', 'freezer')
                if cond not in ['freezer', 'fridge', 'room']: cond = 'freezer'
                
                current_period = {
                    "id": f"{new_roll_id}_p{p.get('Record Index', '0')}",
                    "roll_id": new_roll_id,
                    "condition": cond,
                    "start_ts": start_iso,
                    "end_ts": end_iso,
                    "thaw_penalty": 0,
                    "note": p.get('Record Note', ''),
                    "voided": False,
                    "version": 1
                }
                periods_out.append(current_period)

    # ---- post-pass ----------------------------------------------------
    # 1. Open period from Current State / State Start Time. Without it a roll
    #    has no current condition, so floor life and every move are broken.
    # 2. Archived rolls: close at the last period end time and set archived_ts
    #    (spec 13, v1.4). Orphan penalties already landed on the last period.
    now_iso = datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.000Z')

    def iso(ms):
        return datetime.datetime.fromtimestamp(int(ms) / 1000.0, datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.000Z')

    periods_by_roll = {}
    for p in periods_out:
        periods_by_roll.setdefault(p['roll_id'], []).append(p)

    pairs_by_id = {p['id']: p for p in pairs}
    opened = 0
    for r in rolls_out:
        rd = next((x for x in rolls_map.values() if x.get('assignedPairId') == r['pair_id']
                   and x['meta'].get('LOT No') == r['supplier_lot_no']), None)
        meta = rd['meta'] if rd else {}
        archived = str(meta.get('Archived', '')).lower() == 'true'
        r['archived'] = archived
        mine = periods_by_roll.get(r['id'], [])

        if archived:
            ends = [p['end_ts'] for p in mine if p.get('end_ts')]
            if ends:
                close = max(ends)
                pair = pairs_by_id.get(r['pair_id'])
                if pair and not pair.get('archived_ts'):
                    pair['archived_ts'] = close
            continue

        state = meta.get('Current State') or 'freezer'
        if state not in ('freezer', 'fridge', 'room'):
            state = 'freezer'
        start = meta.get('State Start Time')
        start_iso = iso(start) if start else (max([p['end_ts'] for p in mine if p.get('end_ts')] or [now_iso]))
        periods_out.append({
            "id": r['id'] + "_open",
            "roll_id": r['id'],
            "condition": state,
            "start_ts": start_iso,
            "end_ts": None,
            "thaw_penalty": 0,
            "note": "",
            "kind": "legacy",
            "voided": False,
            "void_reason": None,
            "created_by": "usr_prince",
            "version": 1
        })
        opened += 1
    print(f"opened {opened} current periods")

    # 3. Fill the fields the data model requires (spec 14).
    rolls_per_pair = {}
    for r in rolls_out:
        rolls_per_pair[r['pair_id']] = rolls_per_pair.get(r['pair_id'], 0) + 1
    for p in pairs:
        p.setdefault('location_id', None)
        p.setdefault('slot_no', None)
        p.setdefault('legacy_single', rolls_per_pair.get(p['id'], 0) < 2)
        p.setdefault('note', '')
        p.setdefault('archive_reason', 'Imported as archived from the HTML tool' if p.get('archived') else None)
        p.setdefault('archived_ts', None)
        p.setdefault('created_ts', now_iso)
        p.setdefault('created_by', 'usr_prince')
    for p in periods_out:
        p.setdefault('kind', 'legacy')
        p.setdefault('void_reason', None)
        p.setdefault('created_by', 'usr_prince')

    # 4. Grades: the legacy import defaults (spec 19.7). profile_id stays null,
    #    so every grade follows the default official profile.
    for g in grade_map.values():
        g.setdefault('profile_id', None)

    # 5. One audit entry per imported pair, plus the legacy ID map, so a second
    #    import can match on the old IDs instead of duplicating (spec 13).
    audit_out = [{
        "id": "aud_import_" + p['id'],
        "ts": now_iso, "user_id": "usr_prince",
        "entity": "roll_pair", "entity_id": p['id'], "action": "create",
        "field": None, "old_value": None, "new_value": p['id'],
        "reason": "Imported from HTML tool"
    } for p in pairs]

    id_map = [{"old_id": rid, "new_entity": "roll", "new_id": rd['assignedPairId'] + '-' +
               ('T' if (rd['meta'].get('Roll Position') or '').lower() == 'top'
                else 'B' if (rd['meta'].get('Roll Position') or '').lower() == 'bottom' else 'S')}
              for rid, rd in rolls_map.items() if rd.get('assignedPairId')]

    abf_data = {
        "schema_version": 2,
        "revision": 3,
        "saved_ts": datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.000Z'),
        "saved_by": "usr_prince",
        "users": [
            { "id": "usr_prince", "name": "Prince Khurana", "active": True, "is_admin": True }
        ],
        "settings": [
            { "key": "status_warning_pct", "value_json": "25", "version": 1 },
            { "key": "status_critical_pct", "value_json": "10", "version": 1 },
            { "key": "low_length_warning_m", "value_json": "5", "version": 1 },
            { "key": "min_usable_length_m", "value_json": "0", "version": 1 },
            { "key": "m_per_panel", "value_json": "0.5", "version": 1 },
            { "key": "m_per_setup", "value_json": "1", "version": 1 },
            { "key": "pet_target_tb_mm", "value_json": "13", "version": 1 },
            { "key": "pet_target_lr_mm", "value_json": "11", "version": 1 },
            { "key": "pet_default_tol_mm", "value_json": "2", "version": 1 },
            { "key": "pet_derive_lr_from_width", "value_json": "false", "version": 1 },
            { "key": "pet_panel_width_mm", "value_json": "510", "version": 1 },
            { "key": "pet_panel_height_mm", "value_json": "515", "version": 1 },
            { "key": "pet_back_mirrored", "value_json": "false", "version": 1 },
            { "key": "calc_core_id_mm", "value_json": "83.8", "version": 1 },
            { "key": "calc_abf_um", "value_json": "20", "version": 1 },
            { "key": "calc_pet_um", "value_json": "52.33", "version": 1 },
            { "key": "slots_enabled", "value_json": "true", "version": 1 },
            { "key": "film_widths_mm", "value_json": "[488,484]", "version": 1 },
            { "key": "admin_pin_hash", "value_json": "null", "version": 1 },
            { "key": "last_backup_date", "value_json": "null", "version": 1 },
            { "key": "default_profile_id", "value_json": '"prof_standard"', "version": 1 }
        ],
        "lifetime_profiles": [
            {
                "id": "prof_standard", "name": "Standard (Arrhenius)",
                "room_max_h": 168, "fridge_max_h": 2362.8, "freezer_max_h": 21900, "thaw_penalty_room_h": 4,
                "source": "Engineering Arrhenius model", "effective_from_ts": "2026-09-23T00:00:00.000Z",
                "is_official": True, "superseded_by": None
            },
            {
                "id": "prof_supplier", "name": "Supplier",
                "room_max_h": 24, "fridge_max_h": 337.5, "freezer_max_h": 4320, "thaw_penalty_room_h": 4,
                "source": "Supplier datasheet, to be verified. Engineering estimate only.",
                "effective_from_ts": "2026-09-23T00:00:00.000Z",
                "is_official": False, "superseded_by": None
            }
        ],
        "abf_grades": list(grade_map.values()),
        "projects": [
            {"id": "prj_c4f", "code": "C4F", "name": "Chiplet4Future", "active": True},
            {"id": "prj_shift", "code": "SHIFT", "name": "Shift", "active": True},
            {"id": "prj_horus", "code": "HORUS", "name": "Horus", "active": True}
        ],
        "buildups": [{"id": "bld_" + c.lower().replace("-", ""), "code": c, "active": True}
                     for c in ["BU-01", "BU-02", "BU-03", "BU-04", "BU-05", "TEST", "DOE", "OPT"]],
        "locations": [
            { "id": "loc_fridge1", "name": "Fridge 1", "condition": "fridge", "rows": 4, "cols": 4, "active": True }
        ],
        "roll_pairs": pairs,
        "rolls": rolls_out,
        "condition_periods": periods_out,
        "substrate_lots": [],
        "usage_runs": [],
        "length_measurements": [],
        "pet2edge_values": [],
        "audit_log": audit_out,
        "legacy_id_map": id_map
    }

    with open('abf_data.json', 'w', encoding='utf-8') as f:
        json.dump(abf_data, f, indent=2)
        
    print("Successfully generated abf_data.json from CSV")

if __name__ == '__main__':
    parse_csv()
