#!/usr/bin/env python3
"""Build the company edition of the calendar-podcast skill: the generic skill plus company.json,
packaged two ways: a plugin (-o) and, with --skill-zip, a skill ZIP for Claude's Settings >
Capabilities > Skills > Upload skill (the calendar-podcast/ folder at the top of the ZIP, company.json
inside it). IT keeps company.json OUTSIDE the skill and reruns this for every skill update, so nobody's
settings are lost and nobody sets up again.

Usage:
  python3 build_company_edition.py <skill folder> <company.json> --version 9.1.1 -o calendar-podcast.plugin
      [--skill-zip calendar-podcast.zip] [--name calendar-podcast] [--allow-unset]

Checks company.json has every required key (none empty or <unset>) unless --allow-unset.
Standard library only.
"""
import argparse, json, os, shutil, sys, tempfile, zipfile

REQUIRED = ["company_name", "email_domains", "show_name", "host_name", "default_timezone",
            "elevenlabs_voice_id", "elevenlabs_model", "make_webhook_url", "make_key"]


def empty(v):
    return v is None or (isinstance(v, str) and v.strip() in ("", "<unset>")) or (isinstance(v, list) and not v)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("skill")
    ap.add_argument("company")
    ap.add_argument("--version", required=True)
    ap.add_argument("-o", "--output", required=True)
    ap.add_argument("--skill-zip", help="also write a skill ZIP for Upload skill")
    ap.add_argument("--name", default="calendar-podcast")
    ap.add_argument("--allow-unset", action="store_true")
    a = ap.parse_args()

    if not os.path.isfile(os.path.join(a.skill, "SKILL.md")):
        sys.exit(f"FAIL  {a.skill} has no SKILL.md")
    company = json.load(open(a.company, encoding="utf-8"))
    missing = [k for k in REQUIRED if empty(company.get(k))]
    optional_unset = [k for k in ("it_contact", "make_team_id", "make_relay_scenario_id") if empty(company.get(k))]
    for k in optional_unset:
        print(f"WARN  company.json: {k} is not set", file=sys.stderr)
    if missing and not a.allow_unset:
        sys.exit("FAIL  company.json is missing: " + ", ".join(missing))

    work = tempfile.mkdtemp()
    root = os.path.join(work, a.name)
    skill_dst = os.path.join(root, "skills", a.name)
    shutil.copytree(a.skill, skill_dst, ignore=shutil.ignore_patterns("__pycache__", "*.pyc", "company.json", "node_modules"))
    with open(os.path.join(skill_dst, "company.json"), "w", encoding="utf-8") as f:
        json.dump(company, f, indent=2, ensure_ascii=False)
    os.makedirs(os.path.join(root, ".claude-plugin"))
    with open(os.path.join(root, ".claude-plugin", "plugin.json"), "w", encoding="utf-8") as f:
        json.dump({"name": a.name, "version": a.version,
                   "description": f"{company.get('show_name', 'Calendar Podcast')}: a morning audio brief of your day, "
                                  f"from your Outlook calendar, for {company.get('company_name', 'the company')}.",
                   "author": {"name": f"{company.get('company_name', '')} IT".strip()}}, f, indent=2)
    with open(os.path.join(root, "README.md"), "w", encoding="utf-8") as f:
        f.write(f"# {company.get('show_name', 'Calendar Podcast')}\n\nCompany edition {a.version} for "
                f"{company.get('company_name', '')}. Install it, then say \"set up my calendar podcast\".\n")

    out = os.path.abspath(a.output)
    if os.path.exists(out):
        os.remove(out)
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for d, _, files in os.walk(root):
            for fn in files:
                p = os.path.join(d, fn)
                z.write(p, os.path.relpath(p, root))
    skill_zip = None
    if a.skill_zip:
        skill_zip = os.path.abspath(a.skill_zip)
        if os.path.exists(skill_zip):
            os.remove(skill_zip)
        with zipfile.ZipFile(skill_zip, "w", zipfile.ZIP_DEFLATED) as z:
            for d, _, files in os.walk(skill_dst):
                for fn in files:
                    p = os.path.join(d, fn)
                    z.write(p, os.path.join(a.name, os.path.relpath(p, skill_dst)))
    shutil.rmtree(work)
    print(json.dumps({"ok": True, "output": out, "skill_zip": skill_zip, "version": a.version,
                      "company": company.get("company_name"), "unset": missing, "optional_unset": optional_unset}))


if __name__ == "__main__":
    main()
