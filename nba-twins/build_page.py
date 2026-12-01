"""Builds index.html from page_template.html and out/twins.json (data is embedded so the page works offline)."""
import json, os
here = os.path.dirname(os.path.abspath(__file__))
d = json.load(open(os.path.join(here, "out", "twins.json")))
m = d["meta"]
html = open(os.path.join(here, "page_template.html")).read()
for k, v in {"__VARIANTS__": f"{m['variants']:,}", "__ID_MODEL__": m["identity_model"], "__ID_NAIVE__": m["identity_naive"],
             "__ID_N__": f"{m['identity_n']:,}", "__LEAK_ADJ__": m["leak_adj"], "__LEAK_RAW__": m["leak_raw"], "__LEAK_CHANCE__": m["leak_chance"], "__LEAK_CUT__": m["leak_cut"], "__ID_ALL__": m["identity_allstats"], "__SEASON__": m["current_season"], "__N_CUR__": m["n_current"],
             "__DATA__": json.dumps(d, separators=(",", ":"), ensure_ascii=False)}.items():
    html = html.replace(k, str(v))
open(os.path.join(here, "index.html"), "w").write(html)
print("wrote index.html", len(html))
