#!/usr/bin/env python3
"""Mechanical checks from SKILL.md section 9, run before any audio is generated.

  python3 lint_script.py script.txt --meetings 8 --name Alex [--calendar]

Checks: no digits, symbols, URLs or emoji; the exact greeting, "Let's go in order." and sign-off;
no all-caps acronyms (letter-by-letter ones are hyphenated: K-P-I); "Acme" spelled
Ack-mee; no sentence over 35 words; and the length rule (report days: total within 25%
of 100 + 60 x meetings; calendar days, --calendar: no total target, every meeting paragraph
20 to 70 words). Prints one line per check and a JSON summary. Exit 1 on any FAIL.
The judgement checks in section 9 (facts trace to the source, tone, prior highlights) stay Claude's.
"""
import argparse, json, re, sys

ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
ap.add_argument("script"); ap.add_argument("--meetings", type=int, required=True); ap.add_argument("--name", required=True)
ap.add_argument("--calendar", action="store_true")
a = ap.parse_args()
text = open(a.script, encoding="utf-8").read().strip()
paras = [p.strip() for p in re.split(r"\n\s*\n", text) if p.strip()]
out = []


def chk(label, ok, ev=""):
    out.append({"check": label, "status": "PASS" if ok else "FAIL", "evidence": ev})
    print(("PASS " if ok else "FAIL ") + label + (f": {ev}" if ev else ""))


digits = sorted(set(re.findall(r"\S*\d\S*", text)))
chk("no digits", not digits, ", ".join(digits)[:160])
sym = sorted(set(re.findall(r"[#$%&@/*_<>\[\]{}|~^=+]|https?:\S+|[\U0001F300-\U0001FAFF]", text)))
chk("no symbols, URLs or emoji", not sym, " ".join(sym)[:160])
chk("greeting exact", bool(paras) and bool(re.match(
    rf"Good morning, {re.escape(a.name)}\. Happy (Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\. It's [A-Z][a-z]+ [a-z-]+, and here's your day\.", paras[0])))
chk("'Let's go in order.' present", "Let's go in order." in text)
chk("sign-off exact", bool(paras) and paras[-1].endswith(f"That's your day. Have a great one, {a.name}."))
caps = sorted(set(w for w in re.findall(r"\b[A-Z]{2,}\b", text)))
chk("no all-caps acronyms (hyphenate letters, or write as a word)", not caps, ", ".join(caps))
chk("'Acme' written as Ack-mee", "Acme" not in text)
long = [len(s.split()) for s in re.split(r"(?<=[.!?])\s+", text) if len(s.split()) > 35]
chk("no sentence over 35 words", not long, str(long) if long else "")
words = len(text.split())
if a.calendar:
    meet = [p for p in paras[1:-1] if re.match(r"(First up|At |Then comes|Now, the big one|Last|[A-Z][a-z]+ o'clock|Noon)", p)]
    bad = [len(p.split()) for p in meet if not 20 <= len(p.split()) <= 70]
    chk("calendar day: meeting paragraphs 20 to 70 words", not bad, f"{len(meet)} paragraphs" + (f", out of range: {bad}" if bad else ""))
else:
    target = 100 + 60 * a.meetings
    chk(f"length near 100 + 60 x {a.meetings} = {target} words", abs(words - target) <= 0.25 * target, f"{words} words ({words / target:.0%})")
est = (round(words / 160 * 60), round(words / 140 * 60))
fails = [o for o in out if o["status"] == "FAIL"]
print(json.dumps({"ok": not fails, "fail": len(fails), "words": words, "runtime_secs_est": est, "checks": out}))
sys.exit(1 if fails else 0)
