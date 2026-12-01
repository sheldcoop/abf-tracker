"""Builds sharepoint/abf-lists.json from SHAREPOINT_LIST_BLUEPRINT.md.

The output is pasted into the Power Automate flow (see sharepoint/CREATE_LISTS.md).
Each column becomes SharePoint field XML (no double quotes); indexed columns get Indexed="TRUE".
Run:  python3 sharepoint/build_list_definitions.py
"""
import json, re, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
md = (ROOT / "sharepoint" / "SHAREPOINT_LIST_BLUEPRINT.md").read_text()

# Columns added since the blueprint was written.
EXTRA = {}  # columns not yet in the blueprint go here
EXTRA_INDEX = {}

def field_xml(name, spec, required, indexed):
    s = spec.lower()
    attrs = {"Name": name, "StaticName": name, "DisplayName": name}
    if required: attrs["Required"] = "TRUE"
    if s.startswith("multiple lines"):
        attrs.update(Type="Note", NumLines="6", RichText="FALSE", UnlimitedLengthInDocumentLibrary="TRUE")
        indexed = False  # SharePoint cannot index multi-line columns
    elif s.startswith("yes/no"):
        attrs["Type"] = "Boolean"
    elif s.startswith("number"):
        attrs["Type"] = "Number"
        if "integer" in s: attrs["Decimals"] = "0"
    elif s.startswith("date only"):
        attrs.update(Type="DateTime", Format="DateOnly")
    elif s.startswith("date/time"):
        attrs.update(Type="DateTime", Format="DateTime")
    elif s.startswith("choice"):
        attrs["Type"] = "Choice"
    else:
        attrs.update(Type="Text", MaxLength="255")
    if indexed: attrs["Indexed"] = "TRUE"
    # Single-quoted attributes so the XML can sit inside a JSON string in the flow unescaped.
    xml = "<Field " + " ".join(f"{k}='{v}'" for k, v in attrs.items())
    if attrs["Type"] == "Choice":
        choices = re.search(r"choice:\s*([^)]+)", spec, re.I).group(1).split("/")
        xml += "><CHOICES>" + "".join(f"<CHOICE>{c.strip()}</CHOICE>" for c in choices) + "</CHOICES></Field>"
    elif attrs["Type"] == "Boolean":
        xml += "><Default>0</Default></Field>"
    else:
        xml += " />"
    return xml

lists = []
columns = []
for title, body in re.findall(r"### \d+\) (ABF_\w+)\n(.*?)(?=\n### |\n---)", md, re.S):
    lines = re.findall(r"^- `(\w+)` \((.*)\)$", body, re.M)
    lines += [re.match(r"- `(\w+)` \((.*)\)", l).groups() for l in EXTRA.get(title, [])]
    idx_line = re.search(r"^Indexes:(.*)$", body, re.M)
    indexed = set(re.findall(r"`(\w+)`", idx_line.group(1))) if idx_line else set()
    indexed |= set(EXTRA_INDEX.get(title, []))
    if title != "ABF_Document":
        lines.append(("data_json", "Multiple lines text; the complete record"))
    fields = [field_xml(n, spec, "required" in spec.lower(), n in indexed) for n, spec in lines]
    lists.append({"title": title, "fields": fields})
    columns.append({"list": title, "columns": [{"name": n, "spec": spec} for n, spec in lines]})

out = ROOT / "sharepoint" / "abf-lists.json"
out.write_text(json.dumps(lists, indent=1))
# The app reads the same column list (mirror columns it fills on every save).
gen = ROOT / "react-app" / "src" / "repositories" / "sharepoint" / "columns.generated.json"
gen.parent.mkdir(parents=True, exist_ok=True)
gen.write_text(json.dumps(columns, indent=1))
print(f"{len(lists)} lists, {sum(len(l['fields']) for l in lists)} columns -> {out}")
