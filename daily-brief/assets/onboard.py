#!/usr/bin/env python3
"""Calendar-podcast onboarding check: what this Claude account can do, step by step.

Usage:
  python3 onboard.py                 # check steps O1-O4 (this account's skill copy, network, renderer)
  python3 onboard.py --fix           # accepted for older instructions; nothing to install since v11

Run from anywhere: it finds the skill folder from its own path. Claude runs it at the start of
onboarding (SKILL.md section 0.4) and again after each fix. Connectors (O5, O6) are checked by
Claude with its own tools, not here.

With delivery_route "connector" or "auto" in company.json, a blocked webhook host is a WARN
(the brief goes through the Make connector, which Claude checks with its own tools).

Prints one line per check and a JSON summary on the last line:
  {"ok": bool, "next": "<first step that needs a fix, or null>", "steps": [...], "node_path": "..."}
Each step has: id, name, status (PASS, WARN, FAIL), evidence, fix (a key in SKILL.md 0.4's fix table).
Standard library only. Exits 0 even when a step fails: the JSON says what to do next.
"""
import json, os, shutil, subprocess, sys, urllib.error, urllib.request

SKILL = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REQUIRED = ["company_name", "email_domains", "show_name", "host_name", "default_timezone",
            "elevenlabs_voice_id", "elevenlabs_model", "make_webhook_url", "make_key"]
steps = []


def add(sid, name, status, evidence, fix=None):
    steps.append({"id": sid, "name": name, "status": status, "evidence": evidence, "fix": fix})
    print(f"{status:5s} {sid:3s} {name}: {evidence}" + (f"  -> fix: {fix}" if fix and status != "PASS" else ""))


def empty(v):
    return v is None or (isinstance(v, str) and v.strip() in ("", "<unset>", "(none)")) or (isinstance(v, list) and not v)


def reach(url, data=None, timeout=25):
    """Returns (kind, status, body). kind: 'ok' (the host answered, any HTTP status),
    'blocked' (a proxy or allowlist refused the connection), 'offline' (no network or DNS)."""
    headers = {"User-Agent": "calendar-podcast-onboard"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method="POST" if data is not None else "GET")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return "ok", r.status, r.read(2000).decode("utf-8", "replace").strip()
    except urllib.error.HTTPError as e:
        body = e.read(2000).decode("utf-8", "replace").strip()
        if e.code in (403, 407) and ("x-deny-reason" in {k.lower() for k in e.headers.keys()}
                                     or "proxy" in body.lower()[:400] or "not allowed" in body.lower()[:400]):
            return "blocked", e.code, body
        return "ok", e.code, body
    except urllib.error.URLError as e:
        msg = str(e.reason)
        if "tunnel" in msg.lower() or "403" in msg or "407" in msg or "proxy" in msg.lower():
            return "blocked", None, msg
        return "offline", None, msg
    except Exception as e:  # timeouts, resets
        return "offline", None, str(e)


def main():
    fix_mode = "--fix" in sys.argv[1:]

    # O1: code runs. Reaching this line proves it.
    add("O1", "Code execution", "PASS", f"Python {sys.version.split()[0]} runs in this account")

    # O2: the company edition (company.json inside the skill folder).
    path = os.path.join(SKILL, "company.json")
    company = None
    if not os.path.isfile(path):
        add("O2", "Company edition", "FAIL", "no company.json: this is the generic skill", "edition")
    else:
        try:
            company = json.load(open(path, encoding="utf-8"))
        except ValueError as e:
            add("O2", "Company edition", "FAIL", f"company.json can't be read: {e}", "edition")
        else:
            missing = [k for k in REQUIRED if empty(company.get(k))]
            if missing:
                add("O2", "Company edition", "FAIL", "company.json is missing " + ", ".join(missing), "edition_incomplete")
                company = None
            else:
                add("O2", "Company edition", "PASS", f"{company['company_name']} ({company['show_name']}), delivery_route {company.get('delivery_route') or 'auto'}")
                if empty(company.get("it_contact")):
                    add("O2", "IT contact", "WARN", "it_contact is not set: requests to IT won't name anyone", "edition_optional")

    # O3: network to the hosts the skill needs.
    if company:
        url = str(company["make_webhook_url"])
        host = url.split("/")[2] if url.startswith("https://") else url
        kind, code, body = reach(url, json.dumps({"key": company["make_key"], "mode": "ping", "source": "onboard"}).encode())
        connector_ok = str(company.get("delivery_route") or "auto") in ("connector", "auto")
        if kind in ("blocked", "offline") and connector_ok:
            add("O3", "Network: Make webhook", "WARN",
                f"{host} {kind} from code: briefs go through the Make connector (checked in O5b)", "network_connector")
        elif kind == "blocked":
            add("O3", "Network: Make webhook", "FAIL", f"{host} is blocked by this account's network setting", "network")
        elif kind == "offline":
            add("O3", "Network: Make webhook", "FAIL", f"no network from code ({body[:80]})", "network")
        elif code == 401:
            add("O3", "Network: Make webhook", "FAIL", f"{host} answered 401: the key doesn't match Make", "it_key")
        else:
            try:
                data = json.loads(body)
            except ValueError:
                data = None
            if data and data.get("ok") and data.get("mode") == "ping":
                add("O3", "Network: Make webhook", "PASS", f"{host} answered the ping")
            elif body == "Accepted":
                add("O3", "Network: Make webhook", "FAIL", f"{host} answered 'Accepted': the scenario is off", "it_scenario")
            else:
                add("O3", "Network: Make webhook", "FAIL", f"{host} answered HTTP {code}: {body[:100]}", "it_scenario")
        kind, code, body = reach("https://storage.googleapis.com/")
        add("O3", "Network: audio links", "PASS" if kind == "ok" else "WARN",
            "storage.googleapis.com reachable" if kind == "ok" else f"storage.googleapis.com {kind}: the audio check is skipped (briefs still work)",
            None if kind == "ok" else "network_optional")
        logo = company.get("logo_url")
        if not empty(logo):
            kind, code, body = reach(logo)
            add("O3", "Network: logo", "PASS" if kind == "ok" else "WARN",
                "logo host reachable" if kind == "ok" else f"{logo.split('/')[2]} {kind}: the logo check is skipped (email clients load the logo themselves)",
                None if kind == "ok" else "network_optional")
        hosts = [host, "storage.googleapis.com"] + ([logo.split("/")[2]] if not empty(logo) else [])
    else:
        add("O3", "Network", "WARN", "skipped until the company edition is installed", None)
        hosts = []

    # O4: the renderer (v11): render the bundled sample brief exactly as Make will. Python only, no Node.
    node_path = ""
    try:
        sys.path.insert(0, os.path.join(SKILL, "assets", "render"))
        import render as _render
        ld = lambda *p: json.load(open(os.path.join(SKILL, "assets", *p), encoding="utf-8"))
        script = open(os.path.join(SKILL, "assets", "log", "script.example.txt"), encoding="utf-8").read()
        r = _render.render_all(_render.pack(ld("email", "sample", "episode.json"), ld("log", "log_data.example.json"), script))
        add("O4", "Renderer (email and notes)", "PASS", f"sample brief rendered: email {r['email_bytes']} bytes, notes {r['notes_bytes']} bytes")
    except Exception as e:
        add("O4", "Renderer (email and notes)", "FAIL", f"{type(e).__name__}: {str(e)[:160]}", "render")

    fails = [s for s in steps if s["status"] == "FAIL"]
    print(json.dumps({"ok": not fails, "next": fails[0]["id"] if fails else None, "skill": SKILL,
                      "delivery_route": (company or {}).get("delivery_route") or "auto",
                      "hosts": hosts, "node_path": node_path, "steps": steps}, ensure_ascii=False))


if __name__ == "__main__":
    main()
