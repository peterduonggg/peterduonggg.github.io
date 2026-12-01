"""Meeting notes as HTML, from the notes data (same fields as assets/log/log_data.example.json).

Google Drive converts this HTML into a Google Doc (headings, bullets, tables and bold carry over),
so Make can build the notes from data instead of receiving a Word file. Standard library only:
this file also runs inside Make's Code module (see make_setup.py bundle).
"""
import html as _html


def notes_html(d, script):
    e = lambda s: _html.escape(str(s if s is not None else ""), quote=False)
    out = []
    add = out.append

    def bullets(items, nested=None):
        if not items:
            return
        add("<ul>")
        for it in items:
            if isinstance(it, (list, tuple)) and len(it) == 2:
                k, v = it
                add(f"<li><b>{e(k)}:</b> {e(v)}</li>" if k else f"<li>{e(v)}</li>")
            else:
                add(f"<li>{e(it)}</li>")
        add("</ul>")

    def sub(name):
        add(f"<p><b>{e(name)}</b></p>")

    def table(rows, total):
        add('<table border="1" cellpadding="4" style="border-collapse:collapse">')
        add('<tr style="background:#E7ECF2"><td><b></b></td><td><b>Minutes</b></td><td><b>Share</b></td></tr>')
        for r in rows or []:
            add("<tr>" + "".join(f"<td>{e(c)}</td>" for c in r) + "</tr>")
        add(f"<tr><td><b>Total</b></td><td><b>{e(total)}</b></td><td><b>100%</b></td></tr>")
        add("</table>")

    add(f"<h1>{e(d.get('title', 'Meeting notes'))}</h1>")
    if d.get("summary"):
        add(f"<p>{e(d['summary'])}</p>")
    bullets(d.get("facts"))
    if d.get("overview"):
        add("<h2>Executive Overview (from the report)</h2>")
        add(f"<p>{e(d['overview'])}</p>")
    if d.get("all_day"):
        add("<h2>All-day events</h2>")
        bullets(d["all_day"])

    ms = d.get("meetings") or []
    add(f"<h2>Meetings ({len(ms)})</h2>")
    for i, m in enumerate(ms, 1):
        add(f"<h3>{i}. {e(m.get('title'))} · {e(m.get('category'))}</h3>")
        bullets(m.get("facts"))
        for name, key in (("Prior meeting highlights", "prior"), ("Open items from previous meeting", "open"),
                          ("Talking points", "tp"), ("Questions to ask", "q"), ("Risks", "r")):
            if m.get(key):
                sub(name)
                bullets(m[key])
        if m.get("ai"):
            sub("AI brief")
            add(f"<p>{e(m['ai'])}</p>")
        ag = m.get("agenda")
        if ag:
            sub("Agenda: " + str(ag.get("name", "")))
            if ag.get("free"):
                add(f"<p>{e(ag['free'])}</p>")
            bullets(ag.get("fields"))
            if ag.get("review"):
                add("<ul><li><b>Required review:</b><ul>" + "".join(f"<li>{e(x)}</li>" for x in ag["review"]) + "</ul></li></ul>")
            if ag.get("outcome"):
                bullets([["Required outcome", ag["outcome"]]])
            if ag.get("cut"):
                add("<p><i>The agenda is cut off in the source after this point.</i></p>")

    if d.get("by_category"):
        add("<h2>Scheduled time by category</h2>")
        table(d["by_category"], d.get("total", ""))
    if d.get("by_relationship"):
        sub("By relationship")
        table(d["by_relationship"], d.get("total", ""))
    if d.get("time_note"):
        add(f"<p><i>{e(d['time_note'])}</i></p>")
    if d.get("lead"):
        add("<h2>Lead story</h2>")
        add(f"<p>{e(d['lead'])}</p>")
    paras = [p.strip() for p in str(script or "").split("\n\n") if p.strip()]
    if paras:
        add("<h2>Script (as sent to ElevenLabs)</h2>")
        out.extend(f"<p>{e(p)}</p>" for p in paras)
    if d.get("pron"):
        add("<h2>Pronunciation notes</h2>")
        bullets(d["pron"])
    if d.get("parsing"):
        add("<h2>Parsing notes</h2>")
        bullets(d["parsing"])
    if d.get("feedback"):
        add("<h2>Listener feedback since the last brief</h2>")
        bullets(d["feedback"])
    body = "\n".join(out)
    return ('<html><head><meta charset="utf-8"><style>body{font-family:Calibri,Arial,sans-serif;font-size:11pt}</style>'
            f"<title>{e(d.get('title', ''))}</title></head><body>\n{body}\n</body></html>")
