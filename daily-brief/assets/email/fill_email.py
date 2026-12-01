#!/usr/bin/env python3
"""Fill the Daily Brief email from episode.json. Tokens only: never edits layout or styles.

Usage:
  python3 fill_email.py episode.json email.html [--text email.txt] [--web web.html]

Prints a JSON line with subject, preheader and send_id (use them in the webhook payload).
Stops with an error if any check fails. See FILLING_RULES.md for every rule applied here.
"""
import html, json, os, re, secrets, sys
from datetime import datetime

# ---------------------------------------------------------------- settings ---
# Public HTTPS PNGs (2x). Leave empty to show the text wordmark instead.
LOGO_URL = ""        # green logo for light backgrounds, e.g. .../acme-logo-green-500x80.png
LOGO_DARK_URL = ""   # white logo for Apple Mail dark mode, e.g. .../acme-logo-white-500x80.png
# In the Make pipeline these two links are filled by Make after the email is built.
DEFAULT_EPISODE_URL = "[[AUDIO_LINK]]"
DEFAULT_NOTES_URL = "[[LOG_LINK]]"

LIMITS = {"PREHEADER": 90, "OVERLAP_TEXT": 160, "TITLE": 60, "PREP_NOTE": 90, "ALERT_TEXT": 90}
MAX_ROWS = 12          # more meetings than this: show 11 + a "+N more" row
MAX_ALERTS = 3
HTML_LIMIT = 90_000    # bytes; Gmail clips at about 102 KB
ZWJ = "&zwj;"
# -----------------------------------------------------------------------------

HERE = os.path.dirname(os.path.abspath(__file__))
TOKEN = re.compile(r"\{\{([A-Z_]+)\}\}")


class FillError(ValueError):
    pass


def fail(msg):
    raise FillError("fill_email: " + msg)


def read(*parts):
    return open(os.path.join(HERE, *parts), encoding="utf-8").read()


def fill(tpl, values, where):
    def rep(m):
        k = m.group(1)
        if k not in values:
            fail(f"no value for {{{{{k}}}}} in {where}")
        return values[k]
    return TOKEN.sub(rep, tpl)


def clip(text, limit):
    """Truncate at a word boundary and add an ellipsis."""
    text = " ".join(str(text or "").split())
    if len(text) <= limit:
        return text
    cut = text[: limit - 1]
    if " " in cut[limit // 2:]:
        cut = cut[: cut.rfind(" ")]
    return cut.rstrip(" ,;:-–—") + "…"


def esc(text):
    return html.escape(text, quote=True)


MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec"


def guard(s):
    """Break the patterns that Apple Mail, Gmail and Outlook turn into blue links:
    a zero-width joiner after the colon in times, and between a month and its day."""
    s = re.sub(r"(\d):(?!&zwj;)(\d\d)", r"\1:" + ZWJ + r"\2", s)
    return re.sub(rf"\b({MONTHS})(?!&zwj;) (\d)", r"\1" + ZWJ + r" \2", s)


def t(s):
    return datetime.strptime(s.strip().upper().replace(".", ""), "%I:%M %p")


def hm(dt, zwj):
    h, m = dt.strftime("%I").lstrip("0"), dt.strftime("%M")
    return f"{h}:{ZWJ if zwj else ''}{m}"


def time1(dt, zwj=True):            # "3:15 PM"
    return f"{hm(dt, zwj)} {dt.strftime('%p')}"


def trange(a, b, zwj=True):         # "9:00–9:30 AM" / "11:00 AM–12:00 PM"
    if a.strftime("%p") == b.strftime("%p"):
        return f"{hm(a, zwj)}–{hm(b, zwj)} {b.strftime('%p')}"
    return f"{time1(a, zwj)}–{time1(b, zwj)}"


def dur(mins):
    h, m = divmod(int(mins), 60)
    return f"{h}h {m:02d}m" if h and m else (f"{h}h" if h else f"{m}m")


def date_long(d, zwj=True):         # "Thursday, October 8"
    return f"{d.strftime('%A')}, {d.strftime('%B')}{ZWJ if zwj else ''} {d.day}"


def build(ep):
    d = datetime.strptime(ep["date"], "%Y-%m-%d")
    ms = []
    for m in ep.get("meetings", []):
        ms.append({**m, "_s": t(m["start"]), "_e": t(m["end"]),
                   "type": "External" if str(m.get("type", "")).lower().startswith("ext") else "Internal"})
    ms.sort(key=lambda m: (m["_s"], m["_s"] - m["_e"]))  # start time; on a tie, the longer meeting first
    n = len(ms)

    # overlaps (back-to-back is not an overlap)
    pairs = [(a, b) for i, a in enumerate(ms) for b in ms[i + 1:] if a["_s"] < b["_e"] and b["_s"] < a["_e"]]

    # longest nonstop block: merge meetings that touch or overlap
    blocks = []
    for m in ms:
        if blocks and m["_s"] <= blocks[-1][1]:
            blocks[-1][1] = max(blocks[-1][1], m["_e"])
        else:
            blocks.append([m["_s"], m["_e"]])
    longest = max(blocks, key=lambda b: (b[1] - b[0], -b[0].timestamp())) if blocks else None

    # overlap line in the episode card: "Reporting and Daily Sales ... (11:00)"
    overlap = "; ".join(f"{a['title']} and {b['title']} ({hm(max(a['_s'], b['_s']), False)})" for a, b in pairs)

    # heads-up alerts, in priority order: external meetings, prep needed (overlaps live in the episode card)
    alerts = []
    ext = [m for m in ms if m["type"] == "External"]
    # one row per external meeting; if they would fill every row, the last row summarises the rest
    if len(ext) > MAX_ALERTS:
        shown_ext = ext[: MAX_ALERTS - 1]
    else:
        shown_ext = ext
    for m in shown_ext:
        alerts.append(("External meeting", f"{time1(m['_s'], False)}: {m['title']}."))
    if len(shown_ext) < len(ext):
        rest = len(ext) - len(shown_ext)
        alerts.append(("External meeting", f"{rest} more external meeting{'s' if rest != 1 else ''} today; see the schedule."))
    for p in ep.get("prep_alerts", []) or []:
        alerts.append(("Prep needed", p))
    alerts = alerts[:MAX_ALERTS]

    # preheader: the single most important thing about today
    pre = ep.get("preheader") or (
        f"{n} meeting{'s' if n != 1 else ''}, done by {time1(max(m['_e'] for m in ms), False)}." if n else "No meetings today.")
    pre = clip(pre, LIMITS["PREHEADER"])

    secs = int(ep.get("duration_secs") or 0)
    length = "audio unavailable" if not secs else (f"{secs} sec" if secs < 60 else f"{secs // 60} min {secs % 60} sec")
    subject = f"Calendar Podcast - {d.strftime('%a')}, {d.strftime('%b')} {d.day}"   # same in test and live
    send_id = ep.get("send_id") or f"db-{d.strftime('%Y%m%d')}-{secrets.token_hex(4)}"
    episode_url = ep.get("episode_url", DEFAULT_EPISODE_URL)
    notes_url = ep.get("notes_url", DEFAULT_NOTES_URL)
    web_url = ep.get("web_version_url", "")
    fb = (ep.get("feedback_url") or "").strip()
    if fb and not fb.startswith("https://"):
        fail("feedback_url must be an absolute https:// address")
    sep = "&" if "?" in fb else "?"
    fb_up = f"{fb}{sep}id={send_id}&r=up" if fb else ""
    fb_down = f"{fb}{sep}id={send_id}&r=down" if fb else ""
    logo, logo_dark = ep.get("logo_url", LOGO_URL), ep.get("logo_dark_url", LOGO_DARK_URL) or ep.get("logo_url", LOGO_URL)

    shown = ms if n <= MAX_ROWS else ms[: MAX_ROWS - 1]
    more = n - len(shown)
    return dict(d=d, ms=ms, shown=shown, more=more, n=n, pairs=pairs, longest=longest, alerts=alerts, pre=pre,
                length=length, subject=subject, send_id=send_id, episode_url=episode_url, notes_url=notes_url,
                web_url=web_url, fb_up=fb_up, fb_down=fb_down, logo=logo, logo_dark=logo_dark, overlap=clip(overlap, LIMITS["OVERLAP_TEXT"]))


def html_values(x, kind):
    """kind = 'email' or 'web': picks the snippet folder."""
    sn = (lambda name: read("snippets", name)) if kind == "email" else (lambda name: read("snippets", "web", name))
    rows = []
    for m in x["shown"]:
        rows.append(fill(sn("meeting_row.html"), {
            "TIME_RANGE": trange(m["_s"], m["_e"]),
            "TITLE": guard(esc(clip(m["title"], LIMITS["TITLE"]))),
            "TYPE_TAG": sn("tag_external.html" if m["type"] == "External" else "tag_internal.html"),
            "PREP_NOTE": guard(esc(clip(m.get("prep", ""), LIMITS["PREP_NOTE"]))),
        }, "meeting_row"))
    if x["more"]:
        more_txt = f"+{x['more']} more meeting{'s' if x['more'] != 1 else ''}" + (" in Meeting notes" if x["notes_url"] else "")
        rows.append(fill(sn("meetings_more_row.html"), {"MORE_TEXT": esc(more_txt)}, "meetings_more_row"))
    if not x["n"]:
        rows.append(sn("meetings_empty_row.html"))

    alerts = ""
    if x["alerts"]:
        ar = "".join(fill(sn("alert_row_first.html" if i == 0 else "alert_row.html"),
                          {"ALERT_KIND": esc(k), "ALERT_TEXT": guard(esc(clip(v, LIMITS["ALERT_TEXT"])))}, "alert_row")
                     for i, (k, v) in enumerate(x["alerts"]))
        alerts = fill(sn("alerts_section.html"), {"ALERT_ROWS": ar}, "alerts_section")

    if x["logo"]:
        for u in (x["logo"], x["logo_dark"]):
            if not u.startswith("https://"):
                fail("logo URLs must be absolute https:// addresses")
        brand = fill(sn("brand_logo.html"), {"LOGO_URL": esc(x["logo"]), "LOGO_DARK_URL": esc(x["logo_dark"])}, "brand_logo")
    else:
        brand = sn("brand_wordmark.html")

    lg = x["longest"]
    return {
        "SUBJECT": esc(x["subject"]),
        "PREHEADER": esc(x["pre"]),
        "DATE_LONG": date_long(x["d"]),
        "MEETING_COUNT": str(x["n"]),
        "DONE_BY": time1(max(m["_e"] for m in x["ms"])) if x["n"] else "&mdash;",
        "NONSTOP_BLOCK": dur((lg[1] - lg[0]).seconds // 60) if lg else "&mdash;",
        "NONSTOP_RANGE": trange(lg[0], lg[1]) if lg else "",
        "EPISODE_LENGTH": esc(x["length"]),
        "OVERLAP_BLOCK": fill(sn("overlap_line.html"), {"OVERLAP_LABEL": "Overlaps:" if len(x["pairs"]) > 1 else "Overlap:",
                                                         "OVERLAP_TEXT": guard(esc(x["overlap"]))}, "overlap_line") if x["pairs"] else "",
        "EPISODE_URL": esc(x["episode_url"]),
        "WEB_LINK_BLOCK": fill(sn("view_in_browser.html"), {"WEB_VERSION_URL": esc(x["web_url"])}, "view_in_browser") if x["web_url"] else "",
        "BRAND_BLOCK": brand,
        "ALERTS_BLOCK": alerts,
        "MEETINGS_BLOCK": "\n".join(rows),
        "NOTES_LINK_BLOCK": fill(sn("notes_link.html"), {"NOTES_URL": esc(x["notes_url"])}, "notes_link").rstrip("\n") if x["notes_url"] else "",
        "FEEDBACK_BLOCK": fill(sn("feedback_links.html"), {"FEEDBACK_UP_URL": esc(x["fb_up"]), "FEEDBACK_DOWN_URL": esc(x["fb_down"])},
                               "feedback_links") if x["fb_up"] else "",
        "SEND_ID": esc(x["send_id"]),
    }


def text_values(x):
    lines = []
    for m in x["shown"]:
        row = f"{trange(m['_s'], m['_e'], False)}  {clip(m['title'], LIMITS['TITLE'])} ({m['type']})"
        if m.get("prep"):
            row += f"\n    {clip(m['prep'], LIMITS['PREP_NOTE'])}"
        lines.append(row)
    if x["more"]:
        lines.append(f"+{x['more']} more meetings" + (" in Meeting notes" if x["notes_url"] else ""))
    if not x["n"]:
        lines.append("No meetings on the calendar today.")
    alerts = "".join(f"- {k}: {clip(v, LIMITS['ALERT_TEXT'])}\n" for k, v in x["alerts"])
    lg = x["longest"]
    return {
        "SUBJECT": x["subject"], "PREHEADER": x["pre"], "DATE_LONG": date_long(x["d"], False),
        "MEETING_COUNT": str(x["n"]),
        "DONE_BY": time1(max(m["_e"] for m in x["ms"]), False) if x["n"] else "-",
        "NONSTOP_BLOCK": dur((lg[1] - lg[0]).seconds // 60) if lg else "-",
        "NONSTOP_RANGE": f" ({trange(lg[0], lg[1], False)})" if lg else "",
        "EPISODE_LENGTH": x["length"], "EPISODE_URL": x["episode_url"],
        "OVERLAP_LINE": (("Overlaps: " if len(x["pairs"]) > 1 else "Overlap: ") + x["overlap"] + "\n") if x["pairs"] else "",
        "ALERTS_TEXT": ("HEADS-UP\n" + alerts + "\n") if alerts else "",
        "MEETINGS_TEXT": "\n".join(lines),
        "NOTES_LINE": f"Meeting notes: {x['notes_url']}\n" if x["notes_url"] else "",
        "WEB_LINE": f"View in browser: {x['web_url']}\n" if x["web_url"] else "",
        "FEEDBACK_LINE": f"Useful? Yes: {x['fb_up']}  No: {x['fb_down']}\n" if x["fb_up"] else "",
        "SEND_ID": x["send_id"],
    }


def check_html(out, x, name):
    if "{{" in out:
        fail(f"{name}: unfilled token " + TOKEN.search(out).group(0))
    size = len(out.encode("utf-8"))
    if size >= HTML_LIMIT:
        fail(f"{name}: {size} bytes, over the {HTML_LIMIT} limit")
    for tok in ("[[AUDIO_LINK]]", "[[LOG_LINK]]"):
        if tok in (x["episode_url"], x["notes_url"]) and tok not in out:
            fail(f"{name}: {tok} missing")
    return size


def main(argv):
    if len(argv) < 3:
        sys.exit(__doc__)
    ep = json.load(open(argv[1], encoding="utf-8"))
    for k in ("date",):
        if not ep.get(k):
            fail(f"episode.json needs '{k}'")
    x = build(ep)
    out = fill(read("template.html"), html_values(x, "email"), "template.html")
    size = check_html(out, x, "email")
    open(argv[2], "w", encoding="utf-8").write(out)
    opts = dict(zip(argv[3::2], argv[4::2]))
    if "--text" in opts:
        open(opts["--text"], "w", encoding="utf-8").write(fill(read("template.txt"), text_values(x), "template.txt"))
    if "--web" in opts:
        web = fill(read("web_version.html"), html_values(x, "web"), "web_version.html")
        check_html(web, x, "web")
        open(opts["--web"], "w", encoding="utf-8").write(web)
    print(json.dumps({"subject": x["subject"], "preheader": x["pre"], "send_id": x["send_id"], "bytes": size}, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main(sys.argv)
    except FillError as e:
        sys.exit(str(e))
