#!/usr/bin/env python3
"""Print a readable outline of a Make blueprint: modules in order, filters, mappings, error routes.
Usage: python3 describe_blueprint.py Outlook_upload.blueprint.json
Use it to refresh MAKE_SCENARIO.md after the scenario changes."""
import json, sys


def short(o, n=400):
    s = json.dumps(o, ensure_ascii=False)
    return s if len(s) <= n else s[:n] + "…"


def walk(flow, depth=0):
    pad = "  " * depth
    for m in flow:
        name = (m.get("metadata", {}).get("designer", {}) or {}).get("name", "")
        print(f"{pad}[{m['id']}] {m['module']}" + (f"  \"{name}\"" if name else ""))
        if m.get("filter"):
            f = m["filter"]
            print(f"{pad}    filter \"{f.get('name', '')}\": {short(f.get('conditions'))}")
        mapper = {k: v for k, v in (m.get("mapper") or {}).items() if k not in ("select", "select1", "enter", "choose")}
        if mapper:
            print(f"{pad}    mapper: {short(mapper, 700)}")
        for e in m.get("onerror", []) or []:
            vals = (e.get("mapper") or {}).get("values", {})
            print(f"{pad}    on error -> [{e['id']}] {e['module']} {short(vals, 200)}")
        for i, r in enumerate(m.get("routes", []) or []):
            print(f"{pad}  route {i + 1}:")
            walk(r.get("flow", []), depth + 2)
        for br in m.get("branches", []) or []:
            print(f"{pad}  branch \"{br.get('label') or br.get('type')}\": {short(br.get('conditions'), 200)}")
            walk(br.get("flow", []), depth + 2)
        if m.get("outputs"):
            print(f"{pad}    outputs: {short(m['outputs'], 300)}")


b = json.load(open(sys.argv[1], encoding="utf-8"))
print(f"Scenario: {b.get('name')}")
sc = b.get("metadata", {}).get("scenario", {})
print(f"Settings: sequential={sc.get('sequential')} maxErrors={sc.get('maxErrors')} instant={b.get('metadata', {}).get('instant')} zone={b.get('metadata', {}).get('zone')}")
walk(b["flow"])
