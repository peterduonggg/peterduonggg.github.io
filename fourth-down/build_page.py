"""Builds index.html from page_template.html and out/fourth_down.json (data embedded, works offline)."""
import json, os
here = os.path.dirname(os.path.abspath(__file__))
d = json.load(open(os.path.join(here, "out", "fourth_down.json")))
m = d["meta"]
html = open(os.path.join(here, "page_template.html")).read()
for k, v in {"__CLEAR__": int(m["clear_threshold"]), "__SEASON__": m["current_season"], "__PLAYS__": f"{m['plays']:,}",
             "__HOLDOUT_FROM__": "2022", "__BRIER__": f"{m['wp_brier']:.3f}", "__BRIER_PLAIN__": f"{m['wp_brier_nflfastr_plain']:.3f}",
             "__CONV_N__": f"{m['conv_overall'][2]:,}", "__CONV_PRED__": m["conv_overall"][0], "__CONV_ACT__": m["conv_overall"][1],
             "__SEASONS__": m["seasons"], "__DATA__": json.dumps(d, separators=(",", ":"))}.items():
    html = html.replace(k, str(v))
open(os.path.join(here, "index.html"), "w").write(html)
print("wrote index.html", len(html))
