#!/usr/bin/env python3
"""Turn the Briefly report email into plain text Claude can parse (SKILL.md section 2.1).

The Microsoft 365 connector returns the report as about 64 KB of HTML on one line, which is
too large for one tool result; the app saves it to a file instead. Point this script at that
file (the saved read_resource JSON), or at a raw .html file.

  python3 html_to_text.py <saved read_resource file or .html> [-o report.txt]

Prints a one-line JSON summary (subject, sent time, characters, lines) and writes the text.
Keeps one label or value per line and the "·" bullet lines of agenda tables. Standard library only.
"""
import argparse, html, json, re, sys


def load(path):
    raw = open(path, encoding="utf-8").read()
    meta = {}
    try:
        d = json.loads(raw)
        d = d.get("content", d) if isinstance(d, dict) else d
        if isinstance(d, dict) and "body" in d:
            meta = {"subject": d.get("subject"), "sent": d.get("sentDateTime"),
                    "attachments": [a.get("name") for a in d.get("attachments") or []]}
            body = d["body"]
            return (body.get("content") if isinstance(body, dict) else body) or "", meta
    except ValueError:
        pass
    return raw, meta


def to_text(h):
    h = re.sub(r"(?is)<(script|style|head)\b.*?</\1>", "", h)
    h = re.sub(r"(?is)<!--.*?-->", "", h)
    h = re.sub(r"(?i)<br\s*/?>|</(p|div|tr|li|h[1-6]|table|section)>", "\n", h)
    h = re.sub(r"(?i)<li[^>]*>", "\n· ", h)
    h = re.sub(r"(?i)</t[dh]>", "\t", h)
    t = html.unescape(re.sub(r"<[^>]+>", "", h))
    t = t.replace("‌", "").replace("​", "").replace("\xa0", " ")
    t = re.sub(r"[ \t]+", " ", t)
    lines = [ln.strip() for ln in t.split("\n")]
    return "\n".join(ln for ln in lines if ln) + "\n"


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("path"); ap.add_argument("-o", "--output", default="report.txt")
    a = ap.parse_args()
    try:
        h, meta = load(a.path)
    except OSError as e:
        print(json.dumps({"ok": False, "error": str(e)})); sys.exit(1)
    text = to_text(h)
    open(a.output, "w", encoding="utf-8").write(text)
    meetings = len(re.findall(r"(?m)^Time$", text)) or len(re.findall(r"(?m)^Time\b", text))
    print(json.dumps({"ok": bool(text.strip()), "output": a.output, "chars": len(text), "lines": text.count("\n"),
                      "meeting_blocks": meetings, **meta}, ensure_ascii=False))


if __name__ == "__main__":
    main()
