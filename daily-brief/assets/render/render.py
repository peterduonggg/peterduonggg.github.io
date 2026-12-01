#!/usr/bin/env python3
"""One brief in, the email and the meeting notes out. The same code runs in Claude's sandbox
(as a check) and inside Make's Code module (to build what is sent), so they can't drift apart.

  pack    Combine what Claude wrote into one brief (request format v3):
            python3 render.py pack episode.json log_data.json script.txt -o brief.json --company company.json --person EMAIL
          Adds send_id (once, so the email's hidden id and the Replies row match), started_at and v=3.
          Prints {"send_id", "bytes"}; brief.json is what goes to Make as the "brief" field.

  check   Render a brief exactly as Make will, and save the results to look at:
            python3 render.py check brief.json --out preview/
          Writes email.html, email.txt, notes.html; prints subject, preheader, send_id and sizes.
          Exit 1 on any problem (the same problems Make would hit).

  tag     The person's feedback tag (rows in the Feedback tab carry it, never an address):
            python3 render.py tag company.json person@company.com

  bundle  Write the single-file Python that Make's Code module runs (templates inlined):
            python3 render.py bundle -o render.bundle.py
          make_setup.py prepare puts it into the main scenario.

Standard library only. Python 3.9+.
"""
import json, os, sys
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(ASSETS, "email"))
sys.path.insert(0, HERE)

BRIEF_VERSION = 3
NOTES_REQUIRED = ("title", "meetings")


def render_all(brief, fe=None, nh=None):
    """brief -> {subject, preheader, send_id, html, text, notes_html, email_bytes, notes_bytes}."""
    if fe is None:
        import fill_email as fe
    if nh is None:
        from notes_html import notes_html as nh
    if not isinstance(brief, dict) or brief.get("v") != BRIEF_VERSION:
        raise ValueError(f"brief: expected an object with v={BRIEF_VERSION}")
    ep, notes, script = brief.get("episode") or {}, brief.get("notes") or {}, brief.get("script") or ""
    if not ep.get("date") or not ep.get("send_id"):
        raise ValueError("brief.episode needs date and send_id (run render.py pack)")
    missing = [k for k in NOTES_REQUIRED if k not in notes]
    if missing:
        raise ValueError(f"brief.notes is missing {missing}")
    if len(script.split()) < 40:
        raise ValueError("brief.script is empty or too short")
    x = fe.build(ep)
    out = fe.fill(fe.read("template.html"), fe.html_values(x, "email"), "template.html")
    size = fe.check_html(out, x, "email")
    text = fe.fill(fe.read("template.txt"), fe.text_values(x), "template.txt")
    notes_doc = nh(notes, script)
    return {"subject": x["subject"], "preheader": x["pre"], "send_id": x["send_id"], "html": out, "text": text,
            "notes_html": notes_doc, "email_bytes": size, "notes_bytes": len(notes_doc.encode("utf-8"))}


def person_tag(company, person_email):
    """Short pseudonymous tag for feedback rows: no email address in the link."""
    import hashlib
    raw = (str(company.get("make_key", "")) + "|" + person_email.strip().lower()).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()[:10]


def pack(episode, notes, script, feedback_url="", tag="", started_at=""):
    import secrets
    ep = dict(episode)
    d = datetime.strptime(ep["date"], "%Y-%m-%d")
    ep.setdefault("send_id", f"db-{d.strftime('%Y%m%d')}-{secrets.token_hex(4)}")
    if feedback_url:
        ep["feedback_url"] = feedback_url + (("&" if "?" in feedback_url else "?") + f"p={tag}" if tag else "")
    return {"v": BRIEF_VERSION, "started_at": started_at or datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "episode": ep, "notes": notes, "script": script.strip()}


def _lit(x):
    """repr() with every brace written as an escape. Make parses {{...}} in any module field (the
    Code module's code included) as its own mapping language, so the bundle must not contain {{ or }}."""
    return repr(x).replace("{", "\\x7b").replace("}", "\\x7d")


def bundle():
    """Single-file source for Make's Code module. Make runs the code as a function body with
    `input` set, so everything is defined inline and the last line returns the result."""
    files = {}
    em = os.path.join(ASSETS, "email")
    for name in ("template.html", "template.txt"):
        files[(name,)] = open(os.path.join(em, name), encoding="utf-8").read()
    for kind in ("",):  # Make sends the email only; the web version's snippets stay out of the bundle
        folder = os.path.join(em, "snippets", kind)
        for f in sorted(os.listdir(folder)):
            if f.endswith(".html"):
                key = ("snippets", f) if not kind else ("snippets", "web", f)
                files[key] = open(os.path.join(folder, f), encoding="utf-8").read()
    fe_src = open(os.path.join(em, "fill_email.py"), encoding="utf-8").read()
    fe_src = fe_src.split('\nif __name__ == "__main__":')[0]
    fe_src = fe_src.replace('def read(*parts):\n    return open(os.path.join(HERE, *parts), encoding="utf-8").read()',
                            'def read(*parts):\n    return FILES[tuple(parts)]')
    assert "return FILES[tuple(parts)]" in fe_src, "fill_email.read() changed; update render.bundle()"
    nh_src = open(os.path.join(HERE, "notes_html.py"), encoding="utf-8").read()
    me = open(os.path.abspath(__file__), encoding="utf-8").read()
    ra_src = me[me.index("def render_all("):me.index("\ndef pack(")]
    src = "\n".join([
        "# Generated by assets/render/render.py bundle. Do not edit in Make: edit the skill and run make_setup.py prepare.",
        "import json, types",
        f"BRIEF_VERSION = {BRIEF_VERSION}",
        f"NOTES_REQUIRED = {NOTES_REQUIRED!r}",
        "FILES = {" + ", ".join(f"{_lit(k)}: {_lit(v)}" for k, v in files.items()) + "}",
        "fe = types.SimpleNamespace()",
        "_fe = {'__file__': 'fill_email.py', '__name__': 'fill_email', 'FILES': FILES}",
        f"exec(compile({_lit(fe_src)}, 'fill_email.py', 'exec'), _fe)",
        "for _k, _v in _fe.items(): setattr(fe, _k, _v)",
        "_nh = {}",
        f"exec(compile({_lit(nh_src)}, 'notes_html.py', 'exec'), _nh)",
        ra_src,
        "_raw = input.get('brief')",
        "if not _raw:",
        "    return {'legacy': True, 'subject': '', 'send_id': '', 'html': '', 'notes_html': '', 'email_bytes': 0, 'notes_bytes': 0}",
        "_b = json.loads(_raw) if isinstance(_raw, str) else _raw",
        "_r = render_all(_b, fe, _nh['notes_html'])",
        "return {'subject': _r['subject'], 'send_id': _r['send_id'], 'html': _r['html'], 'notes_html': _r['notes_html'],"
        " 'email_bytes': _r['email_bytes'], 'notes_bytes': _r['notes_bytes'], 'legacy': False}",
    ])
    out = src
    assert "{{" not in out and "}}" not in out, "bundle still has {{ or }}: Make would reject it (Invalid IML)"
    return out


def main(argv):
    import argparse
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("pack"); p.add_argument("episode"); p.add_argument("notes"); p.add_argument("script")
    p.add_argument("-o", "--output", required=True); p.add_argument("--feedback-url", default="")
    p.add_argument("--company", help="company.json: feedback link (make_feedback_url) and the person tag")
    p.add_argument("--person", default="", help="the day owner's email (person_email), for the feedback tag")
    p.add_argument("--started-at", default="", help="when the run started (ISO 8601 UTC, from started_at.txt)")
    t = sub.add_parser("tag"); t.add_argument("company"); t.add_argument("person")
    c = sub.add_parser("check"); c.add_argument("brief"); c.add_argument("--out", default="preview")
    b = sub.add_parser("bundle"); b.add_argument("-o", "--output", required=True)
    a = ap.parse_args(argv[1:])
    try:
        if a.cmd == "pack":
            ld = lambda p: json.load(open(p, encoding="utf-8"))
            fb, tag, ep = a.feedback_url, "", ld(a.episode)
            if a.company:
                co = ld(a.company)
                fb = fb or co.get("make_feedback_url", "")
                tag = person_tag(co, a.person) if a.person else ""
                # The logo comes from the company edition, never by hand: a brief without it shows the plain wordmark.
                for k in ("logo_url", "logo_dark_url"):
                    if co.get(k) and not ep.get(k):
                        ep[k] = co[k]
            br = pack(ep, ld(a.notes), open(a.script, encoding="utf-8").read(), fb, tag, a.started_at.strip())
            s = json.dumps(br, ensure_ascii=False, separators=(",", ":"))
            open(a.output, "w", encoding="utf-8").write(s)
            r = render_all(br)
            print(json.dumps({"ok": True, "send_id": br["episode"]["send_id"], "subject": r["subject"], "preheader": r["preheader"],
                              "started_at": br["started_at"], "bytes": len(s.encode("utf-8"))}, ensure_ascii=False))
        elif a.cmd == "check":
            raw = open(a.brief, encoding="utf-8").read()
            r = render_all(json.loads(raw))
            os.makedirs(a.out, exist_ok=True)
            for name, key in (("email.html", "html"), ("email.txt", "text"), ("notes.html", "notes_html")):
                open(os.path.join(a.out, name), "w", encoding="utf-8").write(r[key])
            print(json.dumps({"ok": True, "subject": r["subject"], "preheader": r["preheader"], "send_id": r["send_id"],
                              "brief_bytes": len(raw.encode("utf-8")), "email_bytes": r["email_bytes"],
                              "notes_bytes": r["notes_bytes"], "out": a.out}, ensure_ascii=False))
        elif a.cmd == "tag":
            print(json.dumps({"ok": True, "tag": person_tag(json.load(open(a.company, encoding="utf-8")), a.person)}))
        else:
            src = bundle()
            open(a.output, "w", encoding="utf-8").write(src)
            print(json.dumps({"ok": True, "output": a.output, "bytes": len(src.encode("utf-8"))}))
    except (ValueError, KeyError, OSError) as e:
        print(json.dumps({"ok": False, "error": str(e)}))
        sys.exit(1)


if __name__ == "__main__":
    main(sys.argv)
