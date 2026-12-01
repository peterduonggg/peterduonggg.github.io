#!/usr/bin/env python3
"""Make setup helper for the company scenario "Outlook upload" (request format v2).

  check    Verify a blueprint against the documented design (MAKE_SCENARIO.md) and, with
           company.json, against the company's key, root folder and error log.
           Use it on a prepared blueprint and on the one IT exports after setup ('prepare' adds the
           recipient check and the 403 "Not allowed" road from recipient_domains or email_domains).

             python3 make_setup.py check Outlook_upload.blueprint.json [company.json]

  prepare  Write a copy of the blueprint filled in for the company: the shared key in every
           filter, the root Drive folder (folder search and create) and the error log in every
           error route. --compact drops Make's editor metadata (1.7 MB -> about 19 KB) so the
           blueprint fits through the Make connector's scenarios_create.

             python3 make_setup.py prepare Outlook_upload.blueprint.json company.json -o prepared.json --compact

  connect  Write the account's connection IDs and webhook ID into a prepared blueprint
           (IDs from the Make connector: connections_list, hooks_create).

             python3 make_setup.py connect prepared.json --drive 111 --sheets 222 --email 333 --hook 444 -o ready.json

  feedback Fill the feedback scenario template (feedback.blueprint.json): its webhook, the error log's
           Feedback tab and the Sheets connection. Needs make_feedback_url in company.json.

             python3 make_setup.py feedback company.json --sheets 222 --hook 555 -o feedback.ready.json

  relay    Fill the relay scenario template (relay.blueprint.json) for the company: webhook URL,
           error-log sheet and the Google Sheets connection. Also writes the relay's scenario
           interface (inputs and outputs) next to it.

             python3 make_setup.py relay company.json --sheets 222 -o relay.ready.json

company.json is the file in SKILL.md section 0.1 (make_key, and under "admin":
drive_root_folder as "Name (ID)" or an ID, make_error_log_sheet as an ID or a link).
Exit code 0 when every check passes (WARN allowed), 1 on any FAIL. Standard library only.
"""
import argparse, json, re, sys

# The working modules, by id (Make keeps ids on export and import).
EXPECTED = {
    1: "gateway:CustomWebHook", 36: "builtin:BasicRouter", 53: "builtin:BasicRouter",
    33: "gateway:WebhookRespond",                                   # Ping reply
    54: "google-drive:makeApiCall", 55: "builtin:BasicIfElse",     # find the person's folder
    56: "google-drive:createAFolder", 60: "builtin:BasicMerge",    # ...or create it
    75: "util:SetVariable2",                                        # personFolderId
    61: "builtin:BasicRouter", 64: "google-drive:searchForFilesFolders", 66: "google-drive:moveAFileIntoATrash",
    65: "google-drive:searchForFilesFolders", 67: "google-drive:moveAFileIntoATrash",   # rerun cleanup
    59: "util:GetVariable2", 42: "google-drive:uploadAFile", 43: "google-drive:shareAFileFolder",
    35: "builtin:BasicRouter", 2: "http:DownloadFile", 44: "google-drive:uploadAFile",
    45: "google-drive:shareAFileFolder", 13: "microsoft-email:createAMessage",
    15: "microsoft-email:sendADraftMessage", 16: "gateway:WebhookRespond", 37: "gateway:WebhookRespond",
    51: "gateway:WebhookRespond",                                   # 401 bad key
    52: "gateway:WebhookRespond",                                   # 403 recipient not allowed (v10.1)
    120: "code:ExecuteCode",                                        # v11: render email + notes from the brief
    124: "google-drive:makeApiCall",                                # v11: rename the converted notes Doc to log_title
}
RENAME_ID = 124
CODE_ID = 120
# Rerun cleanup: each trash step runs only when its search found a file (v10; without this the
# first run of a day logs two false 404 errors).
CLEANUP_FILTER = {66: 64, 67: 65}
# Error routes: log + 500 reply + Ignore on these...
REPLY_ON_ERROR = [33, 54, 56, 120, 42, 124, 43, 2, 44, 45, 13, 15, 16, 37]
# ...and log + Ignore, with NO reply, on the rerun cleanup (Make can reply only once per run).
QUIET_ON_ERROR = [64, 65, 66, 67]
# Every webhook field the skill sends (SKILL.md section 12).
SKILL_FIELDS = {"key", "mode", "to", "person_email", "person_name", "subject", "html_body", "preheader",
                "filename", "log_title", "date", "date_label", "audio_url", "flow_url", "duration_secs",
                "skill_version", "log_docx_base64", "brief"}
# v3 requests carry "brief" (render.py pack) and Make renders the email and notes; v2 requests (v10 and older
# editions) still send html_body and log_docx_base64. Both work until v12.
NOT_ALLOWED_ID, NOT_ALLOWED_LOG_ID = 52, 119


def recipient_domains(company):
    """recipient_domains in company.json, else email_domains. Lowercase, no '@'."""
    doms = company.get("recipient_domains") or company.get("email_domains") or []
    return sorted({d.strip().lower().lstrip("@") for d in doms if d and d.strip()})


def recipient_pattern(doms):
    """One address, nothing else, at one of the domains (matched against lower(...))."""
    return r"^[a-z0-9._%+'-]+@(" + "|".join(re.escape(d) for d in doms) + r")$"


EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
results = []


def record(status, check, evidence="", fix=""):
    results.append({"status": status, "check": check, "evidence": evidence, "fix": fix})
    print(f"{status:5s} {check}: {evidence}" + (f"\n      -> FIX: {fix}" if fix and status != "PASS" else ""))


def walk(flow, parent=None, out=None):
    """Every module as (module, error_parent_or_None), including routes and if/else branches."""
    out = [] if out is None else out
    for m in flow:
        out.append((m, parent))
        for r in m.get("routes", []) or []:
            walk(r.get("flow", []), None, out)
        for br in m.get("branches", []) or []:
            walk(br.get("flow", []), None, out)
        if m.get("onerror"):
            walk(m["onerror"], m, out)
    return out


def index(bp):
    mods = walk(bp["flow"])
    by_id = {m["id"]: m for m, p in mods if p is None}
    errs = {}
    for m, p in mods:
        if p is not None:
            errs.setdefault(p["id"], []).append(m)
    return mods, by_id, errs


def folder_id(v):
    v = (v or "").strip()
    m = re.match(r"^(.*?)\s*\(([A-Za-z0-9_-]{10,})\)\s*$", v)
    if m:
        return m.group(2)
    return v if re.fullmatch(r"[A-Za-z0-9_-]{10,}", v) else None


def sheet_id(v):
    v = (v or "").strip()
    m = re.search(r"/spreadsheets/d/([A-Za-z0-9_-]+)", v)
    return m.group(1) if m else (v if re.fullmatch(r"[A-Za-z0-9_-]{20,}", v) else None)


def conds(m):
    return (m.get("filter") or {}).get("conditions") or []


def keys_in(by_id):
    return {c.get("b") for i in (33, 54, 59, 51) if i in by_id for g in conds(by_id[i]) for c in g if c.get("a") == "{{1.key}}"}


def root_in(by_id):
    q = next((x.get("value", "") for x in (by_id.get(54, {}).get("mapper") or {}).get("qs", []) if x.get("key") == "q"), "")
    m = re.search(r"'([^']*)' in parents", q)
    return (m.group(1) if m else None), (by_id.get(56, {}).get("mapper") or {}).get("folderId")


def check(bp, company):
    mods, by_id, errs = index(bp)
    wrong = [f"[{i}] expected {t}, found {by_id[i]['module'] if i in by_id else 'nothing'}"
             for i, t in EXPECTED.items() if i not in by_id or by_id[i]["module"] != t]
    record("FAIL" if wrong else "PASS", "Modules match MAKE_SCENARIO.md", "; ".join(wrong) or f"{len(EXPECTED)} working modules as documented",
           "Re-import the bundled blueprint, or update MAKE_SCENARIO.md and EXPECTED if the change is intended.")

    # Fields the scenario reads from the webhook must all be ones the skill sends.
    text = json.dumps(bp)
    used = set(re.findall(r"\b1\.([a-z_0-9]+)", text))
    extra = sorted(used - SKILL_FIELDS)
    record("FAIL" if extra else "PASS", "Webhook fields are ones the skill sends", ", ".join(sorted(used)) if not extra else f"unknown: {extra}",
           "Rename the field in Make, or add it to the request in SKILL.md section 12.")

    # Routes and filters.
    ks = keys_in(by_id)
    record("PASS" if len(ks) == 1 and None not in ks else "FAIL", "One shared key in every route filter", f"{len(ks)} distinct value(s)",
           "Every route filter compares {{1.key}} with the same key (run 'prepare').")
    ping = [(c.get("a"), c.get("o"), c.get("b")) for g in conds(by_id.get(33, {})) for c in g]
    record("PASS" if ("{{1.mode}}", "text:equal", "ping") in ping else "FAIL", "Ping route", str(ping)[:160], "Ping: key equals the key AND mode equals ping.")
    bad = [(c.get("a"), c.get("o")) for g in conds(by_id.get(51, {})) for c in g]
    record("PASS" if ("{{1.key}}", "text:notequal") in bad else "FAIL", "Bad key route (401)", str(bad), "Bad key: key does not equal the key.")
    pats = set()
    for i in (54, 59):
        flat = [(c.get("a"), c.get("o"), c.get("b")) for g in conds(by_id.get(i, {})) for c in g]
        ok = ("{{1.mode}}", "text:notequal", "ping") in flat and any(a == "{{1.key}}" and o == "text:equal" for a, o, _ in flat)
        rc = {a: b for a, o, b in flat if o == "text:pattern" and a in ("{{lower(1.to)}}", "{{lower(1.person_email)}}")}
        pats |= set(rc.values())
        ok = ok and len(rc) == 2
        record("PASS" if ok else "FAIL", f"[{i}] {'Prepare folder' if i == 54 else 'Brief'} filter",
               "key, not ping, recipient and person at an allowed domain" if ok else str(flat)[:200],
               "Filter: key equals the key AND mode is not ping AND lower(to) and lower(person_email) match the recipient pattern (run 'prepare').")
    na = by_id.get(NOT_ALLOWED_ID, {})
    na_ok = na.get("module") == "gateway:WebhookRespond" and (na.get("mapper") or {}).get("status") == 403
    record("PASS" if na_ok else "FAIL", f"[{NOT_ALLOWED_ID}] 'Recipient not allowed' route (403)", "present" if na_ok else "missing",
           "Run 'prepare': it adds the route that answers 403 when the recipient is outside the allowed domains.")
    for i, src in CLEANUP_FILTER.items():
        flat = [(c.get("a"), c.get("o")) for g in conds(by_id.get(i, {})) for c in g]
        record("PASS" if (f"{{{{{src}.id}}}}", "exist") in flat else "FAIL", f"[{i}] cleanup runs only when [{src}] found a file",
               str(flat) or "no filter", f"Filter on [{i}]: {{{{{src}.id}}}} exists (run 'prepare').")
    sec = (bp.get("metadata") or {}).get("scenario") or {}
    record("FAIL" if sec.get("sequential") else "PASS", "Process data in order is off", f"sequential={sec.get('sequential')}",
           "Scenario settings: turn off 'Process data in order' (it disables the Webhook responses).")

    # Folder per person and names.
    root_q, root_create = root_in(by_id)
    record("PASS" if root_q and root_q == root_create else "FAIL", "Root folder in [54] and [56]", f"search {root_q!r}, create {root_create!r}",
           "Both must name the same root folder (run 'prepare').")
    l, mp3 = by_id.get(42, {}).get("mapper") or {}, by_id.get(44, {}).get("mapper") or {}
    ok = l.get("convert") is True and l.get("targetType") == "application/vnd.google-apps.document" and l.get("title") == "{{1.log_title}}" \
        and "120.result.notes_html" in str(l.get("data")) and "1.log_docx_base64" in str(l.get("data"))
    record("PASS" if ok else "FAIL", "[42] notes: Google Doc named log_title, from the brief or the Word file", f"convert={l.get('convert')}, title={l.get('title')!r}",
           "Run 'prepare': [42] converts {{120.result.notes_html}} (v3) or the Word file (v2) to a Google Doc titled {{1.log_title}}.")
    rn = by_id.get(RENAME_ID, {}).get("mapper") or {}
    ok = rn.get("method") == "PATCH" and "42.id" in str(rn.get("url")) and "1.log_title" in str(rn.get("body"))
    record("PASS" if ok else "FAIL", f"[{RENAME_ID}] notes Doc renamed to log_title after upload", str(rn.get("url")),
           "Run 'prepare': Make names a converted upload after its file name (.html), and the rerun cleanup searches by log_title.")
    code = by_id.get(CODE_ID, {}).get("mapper") or {}
    src = code.get("codeEditorPython") or ""
    ok = code.get("language") == "python" and "def render_all(" in src and any(x.get("name") == "brief" and x.get("value") == "{{1.brief}}" for x in code.get("input") or [])
    record("PASS" if ok else "FAIL", f"[{CODE_ID}] renderer (Make Code, Python) with the brief as input", f"{len(src)} chars of code",
           "Run 'prepare': it inserts assets/render (render.py bundle) as [120]. Needs a paid Make plan.")
    if src:
        bad = "{{" in src or "}}" in src
        record("FAIL" if bad else "PASS", f"[{CODE_ID}] renderer has no {{{{ or }}}} (Make would reject it as Invalid IML)",
               "found" if bad else "none", "Rebuild with render.py bundle (it escapes every brace).")
        import os, importlib.util, hashlib
        rp = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "render", "render.py")
        spec = importlib.util.spec_from_file_location("cp_render_chk", rp); rm = importlib.util.module_from_spec(spec); spec.loader.exec_module(rm)
        same = src == rm.bundle()
        record("PASS" if same else "FAIL", f"[{CODE_ID}] renderer matches this skill's assets/render",
               "identical" if same else f"differs (scenario sha256 {hashlib.sha256(src.encode()).hexdigest()[:12]})",
               "The scenario runs another version of the renderer: run 'prepare' and import or update the scenario.")
    ok = mp3.get("filename") == "{{1.filename}}" and "personFolderId" in str(l.get("folderId")) and "personFolderId" in str(mp3.get("folderId"))
    record("PASS" if ok else "FAIL", "[42]/[44] use the person's folder and the request's names", f"{l.get('folderId')}, {mp3.get('folderId')}, {mp3.get('filename')}",
           "Folder = the personFolderId variable; MP3 name = {{1.filename}}.")
    for i in (43, 45):
        mp = by_id.get(i, {}).get("mapper") or {}
        record("PASS" if mp.get("type") == "anyone" and mp.get("role") == "reader" else "FAIL", f"[{i}] sharing is anyone / reader",
               f"{mp.get('type')}/{mp.get('role')}", "Type Anyone, Role Reader, or the links ask for a Google sign-in.")
    em = by_id.get(13, {}).get("mapper") or {}
    tokens = set(re.findall(r"\[\[([A-Z_]+)\]\]", str(em.get("content", "")) + str(em.get("subject", ""))))
    ok = tokens == {"AUDIO_LINK", "LOG_LINK"} and em.get("subject") == "{{1.subject}}" and [r.get("address") for r in em.get("toRecipients", [])] == ["{{1.to}}"] and em.get("contentType") == "html" \
        and "120.result.html" in str(em.get("content")) and "1.html_body" in str(em.get("content"))
    record("PASS" if ok else ("WARN" if tokens == {"AUDIO_LINK", "LOG_LINK", "EPISODE_NUMBER"} else "FAIL"), "[13] email: to, subject and the two links",
           f"tokens {sorted(tokens)}, subject {em.get('subject')!r}", "To {{1.to}}, subject {{1.subject}}, HTML body replacing only [[AUDIO_LINK]] and [[LOG_LINK]].")
    found = sorted({a for m, _ in mods for a in EMAIL_RE.findall(json.dumps(m.get("mapper") or {}))})
    record("FAIL" if found else "PASS", "No email address typed into Make", ", ".join(found) or "none", "The recipient comes from {{1.to}}.")

    # Error routes.
    def kinds(i):
        return [x["module"] for x in errs.get(i, [])]
    missing = [i for i in REPLY_ON_ERROR if i in by_id and not ("google-sheets:addRow" in kinds(i) and "gateway:WebhookRespond" in kinds(i) and "builtin:Ignore" in kinds(i))]
    record("FAIL" if missing else "PASS", "Error route with log + 500 reply + Ignore", f"missing on {missing}" if missing else f"{len(REPLY_ON_ERROR)} steps",
           "Add: Google Sheets 'Add a row' to the error log, Webhook response 500 {ok:false, failed_step, error}, Ignore.")
    quiet = [i for i in QUIET_ON_ERROR if i in by_id and not ("google-sheets:addRow" in kinds(i) and "builtin:Ignore" in kinds(i) and "gateway:WebhookRespond" not in kinds(i))]
    record("FAIL" if quiet else "PASS", "Cleanup steps: log + Ignore, no reply", f"wrong on {quiet}" if quiet else "4 steps",
           "Cleanup must never stop or answer the brief: error-log row, then Ignore, no Webhook response.")
    sheets = {str((x.get("mapper") or {}).get("spreadsheetId") or "").rstrip("/").split("/")[-1] for lst in errs.values() for x in lst if x["module"] == "google-sheets:addRow"}
    record("PASS" if len(sheets) == 1 else "FAIL", "All error routes use one error log", f"{len(sheets)} sheet(s)", "Run 'prepare'.")

    if company is not None:
        adm = company.get("admin") or {}
        record("PASS" if ks == {company.get("make_key")} else "FAIL", "Key matches company.json", "same" if ks == {company.get("make_key")} else "different",
               "Run 'prepare', or put the scenario's key in company.json.")
        want = recipient_pattern(recipient_domains(company))
        record("PASS" if pats == {want} else "FAIL", "Recipient domains match company.json", f"{sorted(pats)} vs {want}",
               "Run 'prepare' with this company.json (recipient_domains, else email_domains).")
        rid = folder_id(adm.get("drive_root_folder"))
        record("PASS" if rid and root_q == rid else "FAIL", "Root folder matches company.json", f"{root_q} vs {rid}", "Run 'prepare'.")
        sid = sheet_id(adm.get("make_error_log_sheet"))
        record("PASS" if sid and sheets == {sid} else "FAIL", "Error log matches company.json", f"{sorted(map(str, sheets))} vs {sid}", "Run 'prepare'.")

    conns = sorted({(m["module"].split(":")[0], (m.get("parameters") or {}).get("__IMTCONN__")) for m, _ in mods if (m.get("parameters") or {}).get("__IMTCONN__")})
    print("\nINFO  After import, select the connections: " + ", ".join(sorted({c[0] for c in conns})) + "; then create a new webhook in [1].")


def prepare(bp, company):
    mods, by_id, errs = index(bp)
    adm = company.get("admin") or {}
    key = company.get("make_key")
    rid, sid = folder_id(adm.get("drive_root_folder")), sheet_id(adm.get("make_error_log_sheet"))
    problems = [p for p, ok in [("make_key", key and len(key) >= 16), ("admin.drive_root_folder", rid),
                                ("admin.make_error_log_sheet", sid)] if not ok]
    if problems:
        for p in problems:
            record("FAIL", "prepare", f"company.json: {p} missing or invalid")
        return False
    for m, _ in mods:
        f = m.get("filter") or {}
        for g in f.get("conditions") or []:
            for c in g:
                if c.get("a") == "{{1.key}}":
                    c["b"] = key
    for x in (by_id[54]["mapper"].get("qs") or []):
        if x.get("key") == "q":
            x["value"] = re.sub(r"'[^']*' in parents", f"'{rid}' in parents", x["value"])
    by_id[56]["mapper"]["folderId"] = rid
    # v11: renderer [120] after [59] on the Brief road; [42] and [13] use it for v3 requests.
    import os, importlib.util
    rp = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "render", "render.py")
    spec = importlib.util.spec_from_file_location("cp_render", rp); rmod = importlib.util.module_from_spec(spec); spec.loader.exec_module(rmod)
    code_src = rmod.bundle()
    brief_road = next(r for r in bp["flow"][1]["routes"] if r["flow"] and r["flow"][0].get("id") == 59)
    brief_road["flow"] = [m for m in brief_road["flow"] if m.get("id") != CODE_ID]
    sheets_conn = by_id[42]["onerror"][0]["parameters"].get("__IMTCONN__")
    def err(step):
        return [{"id": 121, "module": "google-sheets:addRow", "version": 2, "parameters": {"__IMTCONN__": sheets_conn},
                 "mapper": {"mode": "select", "from": "drive", "spreadsheetId": sid, "sheetId": "Sheet1", "includesHeaders": True,
                            "useColumnHeaders": True, "valueInputOption": "USER_ENTERED", "insertUnformatted": False,
                            "values": {"Timestamp": '{{formatDate(now; "YYYY-MM-DD HH:mm:ss"; "America/New_York")}}',
                                       "Failed Step": step, "Error Message": "{{120.error.message}}"}}},
                {"id": 122, "module": "gateway:WebhookRespond", "version": 1, "parameters": {},
                 "mapper": {"status": 500, "body": '{"ok":false,"failed_step":"' + step + '","error":"{{replace(120.error.message; """"; "\'")}}"}',
                            "headers": [{"key": "Content-Type", "value": "application/json"}]}},
                {"id": 123, "module": "builtin:Ignore", "version": 1}]
    brief_road["flow"].insert(1, {"id": CODE_ID, "module": "code:ExecuteCode", "version": 0, "parameters": {},
                                  "mapper": {"language": "python", "inputFormat": "editor", "codeEditorPython": code_src,
                                             "input": [{"name": "brief", "value": "{{1.brief}}"}]},
                                  "onerror": err("Render email and notes (Make Code)")})
    by_id[42]["mapper"].update({
        "data": '{{if(1.brief; toBinary(120.result.notes_html); toBinary(1.log_docx_base64; "base64"))}}',
        "filename": '{{1.log_title}}{{if(1.brief; ".html"; "")}}', "title": "{{1.log_title}}"})
    # Make names a converted upload after "filename" (with .html) and ignores "title", so rename it:
    # the rerun cleanup finds the notes by their exact title.
    brief_road["flow"] = [m for m in brief_road["flow"] if m.get("id") != RENAME_ID]
    drive_conn = by_id[42]["parameters"].get("__IMTCONN__")
    def err2(step, mid):
        return [{"id": 125, "module": "google-sheets:addRow", "version": 2, "parameters": {"__IMTCONN__": sheets_conn},
                 "mapper": {"mode": "select", "from": "drive", "spreadsheetId": sid, "sheetId": "Sheet1", "includesHeaders": True,
                            "useColumnHeaders": True, "valueInputOption": "USER_ENTERED", "insertUnformatted": False,
                            "values": {"Timestamp": '{{formatDate(now; "YYYY-MM-DD HH:mm:ss"; "America/New_York")}}',
                                       "Failed Step": step, "Error Message": "{{" + str(mid) + ".error.message}}"}}},
                {"id": 126, "module": "gateway:WebhookRespond", "version": 1, "parameters": {},
                 "mapper": {"status": 500, "body": '{"ok":false,"failed_step":"' + step + '","error":"{{replace(' + str(mid) + '.error.message; """"; "\'")}}"}',
                            "headers": [{"key": "Content-Type", "value": "application/json"}]}},
                {"id": 127, "module": "builtin:Ignore", "version": 1}]
    pos = next(i for i, m in enumerate(brief_road["flow"]) if m.get("id") == 42) + 1
    brief_road["flow"].insert(pos, {"id": RENAME_ID, "module": "google-drive:makeApiCall", "version": 4,
                                    "parameters": {"__IMTCONN__": drive_conn},
                                    "mapper": {"url": "/v3/files/{{42.id}}", "method": "PATCH",
                                               "headers": [{"key": "Content-Type", "value": "application/json"}],
                                               "body": '{"name": "{{replace(1.log_title; """"; "\'")}}"}'},
                                    "onerror": err2("Name Google Doc (Google Drive)", RENAME_ID)})
    by_id[13]["mapper"]["content"] = '{{replace(replace(if(1.brief; 120.result.html; 1.html_body); "[[AUDIO_LINK]]"; 45.shareLink); "[[LOG_LINK]]"; 43.shareLink)}}'
    for i, sent in ((16, "true"), (37, "false")):
        by_id[i]["mapper"]["body"] = by_id[i]["mapper"]["body"].replace('"mode":"{{1.mode}}",', '"mode":"{{1.mode}}","format":{{if(1.brief; 3; 2)}},')
    for i, src in CLEANUP_FILTER.items():
        if i in by_id:
            by_id[i]["filter"] = {"name": "File found", "conditions": [[{"a": f"{{{{{src}.id}}}}", "o": "exist"}]]}
    doms = recipient_domains(company)
    if not doms:
        record("FAIL", "prepare", "company.json: recipient_domains (or email_domains) is empty")
        return False
    pat = recipient_pattern(doms)
    for i in (54, 59):
        g = by_id[i]["filter"]["conditions"][0]
        g[:] = [c for c in g if c.get("o") != "text:pattern"]
        g += [{"a": "{{lower(1.to)}}", "o": "text:pattern", "b": pat},
              {"a": "{{lower(1.person_email)}}", "o": "text:pattern", "b": pat}]
    base = [{"a": "{{1.key}}", "o": "text:equal", "b": key}, {"a": "{{1.mode}}", "o": "text:notequal", "b": "ping"}]
    router = bp["flow"][1]
    router["routes"] = [r for r in router["routes"] if not any(m.get("id") == NOT_ALLOWED_ID for m in r.get("flow", []))]
    log_row = {"id": NOT_ALLOWED_LOG_ID, "module": "google-sheets:addRow", "version": 2,
               "parameters": {"__IMTCONN__": by_id[42]["onerror"][0]["parameters"].get("__IMTCONN__")},
               "filter": {"name": "Recipient not allowed",
                          "conditions": [base + [{"a": "{{lower(1.to)}}", "o": "text:notpattern", "b": pat}],
                                         base + [{"a": "{{lower(1.person_email)}}", "o": "text:notpattern", "b": pat}]]},
               "mapper": {"mode": "select", "from": "drive", "spreadsheetId": sid, "sheetId": "Sheet1",
                          "includesHeaders": True, "useColumnHeaders": True, "valueInputOption": "USER_ENTERED", "insertUnformatted": False,
                          "values": {"Timestamp": '{{formatDate(now; "YYYY-MM-DD HH:mm:ss"; "America/New_York")}}',
                                     "Failed Step": "Recipient not allowed",
                                     "Error Message": "to={{1.to}} person_email={{1.person_email}}"}}}
    reply = {"id": NOT_ALLOWED_ID, "module": "gateway:WebhookRespond", "version": 1, "parameters": {},
             "mapper": {"status": 403, "body": '{"ok":false,"error":"recipient not allowed"}',
                        "headers": [{"key": "Content-Type", "value": "application/json"}]}}
    router["routes"].insert(len(router["routes"]) - 1, {"flow": [log_row, reply]})
    n = 1
    for lst in errs.values():
        for x in lst:
            if x["module"] == "google-sheets:addRow":
                x["mapper"]["spreadsheetId"] = sid
                n += 1
    record("PASS", "prepare", f"key set, root folder {rid}, error log {sid} on {n} rows, recipients limited to {doms}")
    return True


def strip_metadata(bp):
    """Drop per-module editor metadata (positions, restore, expect). The logic is unchanged."""
    def go(flow):
        for m in flow:
            m.pop("metadata", None)
            for k in ("routes", "branches"):
                for r in m.get(k) or []:
                    go(r.get("flow") or [])
            if m.get("onerror"):
                go(m["onerror"])
    go(bp["flow"])
    meta = bp.get("metadata") or {}
    bp["metadata"] = {k: meta[k] for k in ("version", "instant", "scenario", "zone") if k in meta} or {"version": 1}
    return bp


APP_CONN = {"google-drive": "drive", "google-sheets": "sheets", "microsoft-email": "email"}


def connect(bp, ids):
    mods, by_id, errs = index(bp)
    counts = {}
    for m, _ in mods:
        app = m["module"].split(":")[0]
        if app in APP_CONN and "__IMTCONN__" in (m.get("parameters") or {}):
            m["parameters"]["__IMTCONN__"] = ids[APP_CONN[app]]
            counts[app] = counts.get(app, 0) + 1
    by_id[1].setdefault("parameters", {})["hook"] = ids["hook"]
    record("PASS", "connect", f"connections set on {counts}; webhook {ids['hook']} on [1]")


def relay(company, sheets_conn, here):
    tpl = json.load(open(f"{here}/relay.blueprint.json", encoding="utf-8"))
    url = company.get("make_webhook_url") or ""
    sid = sheet_id((company.get("admin") or {}).get("make_error_log_sheet"))
    if not url.startswith("https://hook.") or not sid:
        record("FAIL", "relay", "company.json needs make_webhook_url and admin.make_error_log_sheet")
        return None, None
    text = json.dumps(tpl).replace("<WEBHOOK_URL>", url).replace("<ERROR_LOG_SHEET>", sid)
    bp = json.loads(text)
    for m in bp["flow"]:
        if m["module"] == "google-sheets:addRow":
            m["parameters"]["__IMTCONN__"] = sheets_conn
    iface = json.load(open(f"{here}/relay.interface.json", encoding="utf-8"))
    fields = [x["name"] for x in iface["input"]]
    missing = sorted((SKILL_FIELDS | {"request_id"}) - set(fields))
    record("FAIL" if missing else "PASS", "relay inputs cover every request field", f"missing {missing}" if missing else f"{len(fields)} inputs")
    posted = {x["name"] for x in bp["flow"][0]["mapper"]["urlEncodedBodyContent"]}
    record("PASS" if posted == SKILL_FIELDS else "FAIL", "relay posts every request field", f"{len(posted)} fields")
    return bp, iface


def feedback(company, sheets_conn, hook_id, here):
    """Fill feedback.blueprint.json: webhook, Feedback tab of the error log, Sheets connection, and the
    page's own form address (make_feedback_url, the URL of hook_id)."""
    tpl = open(f"{here}/feedback.blueprint.json", encoding="utf-8").read()
    url = company.get("make_feedback_url") or ""
    sid = sheet_id((company.get("admin") or {}).get("make_error_log_sheet"))
    if not url.startswith("https://hook.") or not sid:
        record("FAIL", "feedback", "company.json needs make_feedback_url (the feedback webhook's URL) and admin.make_error_log_sheet")
        return None
    bp = json.loads(tpl.replace("<FEEDBACK_URL>", url).replace("<ERROR_LOG_SHEET>", sid))
    for m, _ in walk(bp["flow"]):
        if m["module"] == "gateway:CustomWebHook":
            m["parameters"]["hook"] = hook_id
        if m["module"] == "google-sheets:addRow":
            m["parameters"]["__IMTCONN__"] = sheets_conn
    left = [t for t in ("<FEEDBACK_URL>", "<ERROR_LOG_SHEET>", "<HOOK_ID>", "<SHEETS_CONNECTION>") if t in json.dumps(bp)]
    record("FAIL" if left else "PASS", "feedback scenario filled", f"unfilled {left}" if left else f"hook {hook_id}, Feedback tab of {sid}")
    return bp


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("check"); c.add_argument("blueprint"); c.add_argument("company", nargs="?")
    p = sub.add_parser("prepare"); p.add_argument("blueprint"); p.add_argument("company"); p.add_argument("-o", "--output", required=True)
    p.add_argument("--compact", action="store_true", help="drop editor metadata so the blueprint fits the Make connector")
    n = sub.add_parser("connect"); n.add_argument("blueprint"); n.add_argument("-o", "--output", required=True)
    for k in ("drive", "sheets", "email", "hook"):
        n.add_argument(f"--{k}", type=int, required=True)
    r = sub.add_parser("relay"); r.add_argument("company"); r.add_argument("--sheets", type=int, required=True); r.add_argument("-o", "--output", required=True)
    f = sub.add_parser("feedback"); f.add_argument("company"); f.add_argument("--sheets", type=int, required=True)
    f.add_argument("--hook", type=int, required=True); f.add_argument("-o", "--output", required=True)
    a = ap.parse_args()
    if a.cmd == "feedback":
        import os
        bp = feedback(json.load(open(a.company, encoding="utf-8")), a.sheets, a.hook, os.path.dirname(os.path.abspath(__file__)))
        if bp:
            json.dump(bp, open(a.output, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
            print(f"Wrote {a.output}")
        fails = [x for x in results if x["status"] == "FAIL"]
        print(json.dumps({"ok": not fails, "fail": len(fails)}))
        sys.exit(1 if fails else 0)
    if a.cmd == "relay":
        import os
        company = json.load(open(a.company, encoding="utf-8"))
        bp, iface = relay(company, a.sheets, os.path.dirname(os.path.abspath(__file__)))
        if bp:
            json.dump(bp, open(a.output, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
            ip = a.output.rsplit(".json", 1)[0] + ".interface.json"
            json.dump(iface, open(ip, "w", encoding="utf-8"), indent=2)
            print(f"Wrote {a.output} and {ip}")
        fails = [x for x in results if x["status"] == "FAIL"]
        print(json.dumps({"ok": not fails, "fail": len(fails)}))
        sys.exit(1 if fails else 0)
    try:
        bp = json.load(open(a.blueprint, encoding="utf-8"))
        company = json.load(open(a.company, encoding="utf-8")) if getattr(a, "company", None) else None
    except (OSError, ValueError) as e:
        print(f"FAIL  input: {e}"); sys.exit(1)
    if a.cmd == "prepare":
        if not prepare(bp, company):
            sys.exit(1)
        if a.compact:
            strip_metadata(bp)
        with open(a.output, "w", encoding="utf-8") as f:
            json.dump(bp, f, ensure_ascii=False, **({"separators": (",", ":")} if a.compact else {"indent": 4}))
        print(f"\nWrote {a.output}. Checking it:\n")
        results.clear()
    if a.cmd == "connect":
        connect(bp, {"drive": a.drive, "sheets": a.sheets, "email": a.email, "hook": a.hook})
        with open(a.output, "w", encoding="utf-8") as f:
            json.dump(bp, f, ensure_ascii=False, separators=(",", ":"))
        print(f"Wrote {a.output}. Checking it:\n")
        results.clear()
    check(bp, company)
    fails = [r for r in results if r["status"] == "FAIL"]
    print(json.dumps({"ok": not fails, "fail": len(fails), "warn": sum(r["status"] == "WARN" for r in results), "checks": len(results)}))
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
