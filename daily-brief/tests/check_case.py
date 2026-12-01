#!/usr/bin/env python3
"""Grade one test-mode run against a regression case (SKILL.md section 0.2, test mode).

  python3 tests/check_case.py tests/cases/2026-10-15 tests/out/2026-10-15

The run folder holds what Claude wrote for the case: script.txt, episode.json and log_data.json.
expected.json in the case folder says what a correct run must show:
  meetings          meeting count (episode.json and the notes)
  lead              text the notes' lead story must contain (the lead rule, section 4)
  check             meetings (by a phrase of the title) whose Category check must start with CHECK (section 3)
  external/internal meetings whose email tag must be External / Internal
  overlaps          overlapping pairs the email shows (computed by the renderer)
  script_contains / script_not_contains   phrases (case-insensitive)
  why               the reasoning, printed on a failure
Also runs the script lint (assets/tools/lint_script.py) and renders the brief (assets/render).
Exit 0 when every check passes, 1 otherwise. Standard library only.
"""
import json, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
SKILL = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(SKILL, "assets", "render"))
sys.path.insert(0, os.path.join(SKILL, "assets", "email"))


def main(case_dir, run_dir):
    exp = json.load(open(os.path.join(case_dir, "expected.json")))
    case = json.load(open(os.path.join(case_dir, "case.json")))
    rows = []

    def rec(name, ok, evidence):
        rows.append({"check": name, "status": "PASS" if ok else "FAIL", "evidence": evidence})

    def load(name, kind="json"):
        p = os.path.join(run_dir, name)
        if not os.path.exists(p):
            rec(f"{name} written", False, "missing")
            return None
        return json.load(open(p, encoding="utf-8")) if kind == "json" else open(p, encoding="utf-8").read()

    script, ep, notes = load("script.txt", "text"), load("episode.json"), load("log_data.json")
    if script is None or ep is None or notes is None:
        return finish(rows, exp)

    n = exp["meetings"]
    rec("meeting count", len(ep.get("meetings", [])) == n and len(notes.get("meetings", [])) == n,
        f"email {len(ep.get('meetings', []))}, notes {len(notes.get('meetings', []))}, expected {n}")

    lint = subprocess.run([sys.executable, os.path.join(SKILL, "assets", "tools", "lint_script.py"),
                           os.path.join(run_dir, "script.txt"), "--meetings", str(n), "--name", case["listener"]]
                          + (["--calendar"] if case.get("source") == "calendar" else []), capture_output=True, text=True)
    last = (lint.stdout.strip().splitlines() or ["{}"])[-1]
    try:
        lj = json.loads(last)
        bad = [c["check"] for c in lj.get("checks", []) if c["status"] != "PASS"]
        rec("script lint", lint.returncode == 0, f"{lj.get('words')} words" + (f"; failed: {bad}" if bad else ""))
    except ValueError:
        rec("script lint", False, (lint.stdout + lint.stderr)[-200:])

    lead = str(notes.get("lead", ""))
    rec("lead story", exp["lead"].lower() in lead.lower(), lead[:140] or "no lead in the notes")

    def find(phrase):
        return [m for m in notes.get("meetings", []) if phrase.lower() in str(m.get("title", "")).lower()]

    for phrase in exp.get("check", []):
        ms = find(phrase)
        facts = {str(k).lower(): str(v) for m in ms for k, v in (m.get("facts") or [])}
        val = facts.get("category check", "")
        rec(f"CHECK on '{phrase}'", bool(ms) and val.upper().startswith("CHECK"), val[:120] or ("meeting not found" if not ms else "no Category check fact"))

    for want in ("external", "internal"):
        for phrase in exp.get(want, []):
            ms = [m for m in ep.get("meetings", []) if phrase.lower() in str(m.get("title", "")).lower()]
            got = [str(m.get("type", "")) for m in ms]
            rec(f"'{phrase}' tagged {want.title()}", bool(ms) and all(g.lower().startswith(want[:3]) for g in got), ", ".join(got) or "meeting not found")

    low = script.lower()
    for ph in exp.get("script_contains", []):
        rec(f"script says '{ph}'", ph.lower() in low, "found" if ph.lower() in low else "missing")
    for ph in exp.get("script_not_contains", []):
        rec(f"script avoids '{ph}'", ph.lower() not in low, "absent" if ph.lower() not in low else "present")

    try:
        import render, fill_email
        br = render.pack(ep, notes, script)
        r = render.render_all(br)
        pairs = len(fill_email.build(ep)["pairs"])
        rec("brief renders (email + notes)", True, f"brief {len(json.dumps(br)) // 1024} KB, email {r['email_bytes']} B, notes {r['notes_bytes']} B")
        if "overlaps" in exp:
            rec("overlaps in the email", pairs == exp["overlaps"], f"{pairs}, expected {exp['overlaps']}")
    except Exception as e:  # noqa: BLE001 - report any renderer failure as a failed check
        rec("brief renders (email + notes)", False, f"{type(e).__name__}: {e}")
    return finish(rows, exp)


def finish(rows, exp):
    fails = [r for r in rows if r["status"] != "PASS"]
    for r in rows:
        print(f"{r['status']:5s} {r['check']}: {r['evidence']}")
    if fails and exp.get("why"):
        print(f"\nWhy this case expects what it does: {exp['why']}")
    print(json.dumps({"ok": not fails, "fail": len(fails), "checks": len(rows)}))
    return 0 if not fails else 1


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    sys.exit(main(sys.argv[1], sys.argv[2]))
