#!/usr/bin/env python3
"""Calendar-podcast preflight: company settings, Make ping (with the shared key), logo links.

Usage:
  python3 preflight.py company.json                 # all checks (IT setup step I7)
  python3 preflight.py company.json --ping          # settings + Make ping (IT, after a change)

company.json uses the keys in SKILL.md section 0.1. Prints one line per check and a JSON
summary; exits 1 if any required check FAILs. The ping sends {"key", "mode": "ping"} only:
Make's Ping route answers without uploading or emailing.
"""
import json, re, sys, urllib.error, urllib.request

REQUIRED = ["company_name", "email_domains", "show_name", "host_name", "default_timezone",
            "elevenlabs_voice_id", "elevenlabs_model", "make_webhook_url", "make_key"]
results = []
# Optional keys that people see in messages; warn when they are empty or <unset>.
OPTIONAL_SHOWN = {"it_contact": "Set it to the person or address people should contact; every 'ask IT' note names it."}


def record(step, status, check, evidence="", fix=""):
    results.append({"step": step, "status": status, "check": check, "evidence": evidence, "fix": fix})
    print(f"{status:5s} {step:4s} {check}: {evidence}" + (f"  -> FIX: {fix}" if fix and status != "PASS" else ""))


def empty(v):
    return v is None or (isinstance(v, str) and v.strip() in ("", "<unset>", "(none)")) or (isinstance(v, list) and not v)


def check_settings(c):
    missing = [k for k in REQUIRED if empty(c.get(k))]
    if missing:
        record("I7", "FAIL", "Company settings complete", "missing: " + ", ".join(missing),
               "This isn't a finished company edition: IT fills company.json (SKILL.md section 0.3) and rebuilds it.")
    else:
        record("I7", "PASS", "Company settings complete", f"{len(REQUIRED)} required keys present")
    doms = c.get("email_domains")
    if not empty(doms):
        bad = [d for d in (doms if isinstance(doms, list) else [doms]) if not re.fullmatch(r"[a-z0-9.-]+\.[a-z]{2,}", str(d).lower())]
        if not isinstance(doms, list) or bad:
            record("I7", "FAIL", "email_domains", repr(doms), 'Use a list of bare domains, for example ["acme.com"].')
    route = str(c.get("delivery_route") or "auto")
    if route not in ("connector", "webhook", "auto"):
        record("I7", "FAIL", "delivery_route", repr(route), 'Use "connector", "webhook" or "auto".')
    elif route != "webhook":
        need = [k for k in ("make_team_id", "make_relay_scenario_id") if empty(c.get(k))]
        if need:
            record("I7", "FAIL" if route == "connector" else "WARN", "Make connector route settings", "missing: " + ", ".join(need),
                   "Run IT_SETUP.md steps 7 and 8 (main and relay scenarios) and record the IDs in company.json.")
        else:
            record("I7", "PASS", "Make connector route settings", f"team {c.get('make_team_id')}, relay scenario {c.get('make_relay_scenario_id')}")
    for k in OPTIONAL_SHOWN:
        if empty(c.get(k)):
            record("I7", "WARN", k, "not set", OPTIONAL_SHOWN[k])
    key = c.get("make_key")
    if not empty(key) and len(str(key)) < 16:
        record("I7", "FAIL", "make_key", "shorter than 16 characters",
               "Generate one: python3 -c \"import secrets; print('cp_' + secrets.token_urlsafe(24))\"")
    return not missing



def ping(c):
    url = str(c.get("make_webhook_url", ""))
    if not url.startswith("https://"):
        record("I7", "FAIL", "Webhook URL", repr(url), "Set make_webhook_url to the scenario's custom webhook (https://hook...make.com/...).")
        return
    host = url.split("/")[2]
    req = urllib.request.Request(url, data=json.dumps({"key": c.get("make_key", ""), "mode": "ping", "source": "preflight"}).encode(),
                                 headers={"Content-Type": "application/json"}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            body, status = r.read(4000).decode("utf-8", "replace").strip(), r.status
    except urllib.error.HTTPError as e:
        body = e.read(2000).decode("utf-8", "replace").strip()
        record("O3", "PASS", "Network path to Make", f"{host} answered HTTP {e.code}")
        if e.code == 401:
            fix = "The key in company.json doesn't match the scenario's key filters: IT fixes one or the other and rebuilds the edition."
        elif "failed to initialize" in body.lower():
            fix = "A module or connection in the scenario is broken: IT opens it, fixes the red-flagged module, saves and switches it On."
        elif e.code in (404, 410):
            fix = "The webhook URL is wrong or the webhook was deleted: copy the URL from the scenario's Custom webhook module."
        else:
            fix = "IT checks the scenario History for this request."
        record("O3", "FAIL", "Make scenario ready", f"HTTP {e.code}: {body[:160]}", fix)
        return
    except Exception as e:  # network / proxy
        if str(c.get("delivery_route") or "auto") in ("connector", "auto"):
            record("O3", "WARN", "Network path to Make", str(e)[:200],
                   f"{host} isn't reachable from here. Briefs use the Make connector route instead; nothing to fix unless you want the webhook route.")
        else:
            record("O3", "FAIL", "Network path to Make", str(e)[:200],
                   f"Allow the webhook host ({host}) in this environment's network settings, or set delivery_route to auto.")
        return
    record("O3", "PASS", "Network path to Make", f"{host} answered HTTP {status}")
    try:
        data = json.loads(body)
    except ValueError:
        data = None
    if data is None:
        record("O3", "WARN" if body == "Accepted" else "FAIL", "Make scenario ready", f"reply {body[:80]!r}",
               "Make received it but no reply step ran: the scenario is off or set to 'Run once' (IT switches it On), "
               "or it isn't on request format v2 yet (MAKE_SCENARIO.md).")
        return
    if not (data.get("ok") and data.get("mode") == "ping"):
        record("O3", "FAIL", "Make scenario ready", body[:160], 'The Ping route must reply {"ok": true, "mode": "ping"}.')
        return
    record("O3", "PASS", "Make scenario ready", f"ping ok, scenario {data.get('scenario', '?')}")


def logos(c):
    for key in ("logo_url", "logo_dark_url"):
        url = c.get(key)
        if empty(url):
            record("I6", "WARN", key, "not set: the email shows the ACME wordmark",
                   "Host the PNGs (SKILL.md 'Logo in the email') and put the links in company.json.")
            continue
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"Range": "bytes=0-2047"}), timeout=30) as r:
                ctype = r.headers.get("Content-Type", "")
                ok = r.status in (200, 206) and ctype.startswith("image/")
                record("I6", "PASS" if ok else "WARN", key, f"HTTP {r.status}, {ctype}",
                       "The link must serve the image itself (not a sign-in or preview page); make the file public.")
        except Exception as e:
            msg = str(e)
            if "403" in msg or "tunnel" in msg.lower() or "proxy" in msg.lower():
                record("I6", "WARN", key, "not checked: this environment's network blocks the host",
                       "Open the link in a browser that isn't signed in. It must show the image itself.")
            else:
                record("I6", "WARN", key, msg[:160],
                       "Email clients will show a broken image, not the wordmark: make the file public, or empty this key to use the wordmark.")


def main():
    args = sys.argv[1:]
    if not args or args[0].startswith("-"):
        sys.exit(__doc__)
    try:
        c = json.load(open(args[0], encoding="utf-8"))
    except (OSError, ValueError) as e:
        record("I7", "FAIL", "company.json", str(e)[:160], "This copy has no company settings: install the company edition from IT.")
        print(json.dumps({"ok": False, "fails": 1, "warns": 0, "results": results}))
        sys.exit(1)
    complete = check_settings(c)
    if complete:
        ping(c)
    if "--ping" not in args:
        logos(c)
    fails = [r for r in results if r["status"] == "FAIL"]
    print(json.dumps({"ok": not fails, "fails": len(fails), "warns": sum(r["status"] == "WARN" for r in results),
                      "results": results}, ensure_ascii=False))
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
