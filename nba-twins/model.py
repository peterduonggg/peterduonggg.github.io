"""
NBA Statistical Twins
=====================
Which player in today's NBA is the closest statistical match to the all-time greats?

Data: Basketball Reference season tables, via github.com/sumitrodatta/bball-reference-datasets
Population: NBA regular seasons 1974 onward (the first year per-100-possession and BPM data exist).
Current players: everyone with 1,000+ minutes in 2025-26.

Method, in order:
1. One row per player-season (players traded mid-season use their combined row).
2. Era adjustment: every stat is converted to a z-score against the players in the SAME season,
   so a 1988 stat line and a 2026 stat line are each measured against their own league.
3. Stats are grouped into categories, and each category gets one vote, so related stats
   (points and usage, assists and assist rate) can't outvote everything else.
4. Distance from the legend's season (or prime) to every current player's 2025-26 season.
5. Robustness: thousands of reasonable model variants (minutes cutoff, scaling, distance,
   weights, a dropped stat, body on or off). A twin has to hold up across them, not win one.
6. Validation: an "identity test". If the features describe a player's style, a player's
   closest season in history should usually be another season of his own.
"""
import json, os, sys
import numpy as np
import pandas as pd

DATA = sys.argv[1] if len(sys.argv) > 1 else "/tmp/bref/Data"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(23)

CURRENT = 2026          # 2025-26 season
FIRST = 1974            # first season with per-100 and BPM
N_VARIANTS = 3000

LEGENDS = [
    ("jordami01", "Michael Jordan"), ("johnsma02", "Magic Johnson"), ("birdla01", "Larry Bird"),
    ("nowitdi01", "Dirk Nowitzki"), ("olajuha01", "Hakeem Olajuwon"), ("onealsh01", "Shaquille O'Neal"),
    ("duncati01", "Tim Duncan"), ("bryanko01", "Kobe Bryant"), ("jamesle01", "LeBron James"),
    ("curryst01", "Stephen Curry"),
]

# category -> features. Each category gets one vote.
CATS = {
    "Scoring volume": ["pts_per_100_poss", "usg_percent"],
    "Efficiency": ["ts_percent"],
    "Shot profile": ["x3p_ar", "f_tr"],
    "Playmaking": ["ast_percent", "tov_percent"],
    "Rebounding": ["orb_percent", "drb_percent"],
    "Defense": ["stl_percent", "blk_percent", "dbpm"],
    "Impact": ["obpm"],
    "Body": ["ht_in_in", "wt"],
}
FEATS = [f for fs in CATS.values() for f in fs]

# ---------------------------------------------------------------- load
def one_row_per_season(df):
    df = df[df.lg == "NBA"].copy()
    multi = df.team.astype(str).str.match(r"^\d+TM$|^TOT$")
    has_multi = df[multi].set_index(["season", "player_id"]).index
    key = df.set_index(["season", "player_id"]).index
    return df[multi | ~key.isin(has_multi)]

adv = one_row_per_season(pd.read_csv(f"{DATA}/Advanced.csv"))
p100 = one_row_per_season(pd.read_csv(f"{DATA}/Per 100 Poss.csv"))
pg = one_row_per_season(pd.read_csv(f"{DATA}/Player Per Game.csv"))
car = pd.read_csv(f"{DATA}/Player Career Info.csv")[["player_id", "ht_in_in", "wt"]]

df = adv.merge(p100[["season", "player_id", "pts_per_100_poss"]], on=["season", "player_id"]) \
        .merge(pg[["season", "player_id", "pts_per_game", "trb_per_game", "ast_per_game", "mp_per_game"]],
               on=["season", "player_id"]) \
        .merge(car, on="player_id", how="left")
df = df[(df.season >= FIRST) & (df.season <= CURRENT)].copy()
for c in FEATS + ["mp", "age"]:
    df[c] = pd.to_numeric(df[c], errors="coerce")
df = df.dropna(subset=FEATS + ["mp"]).reset_index(drop=True)
print("player-seasons:", len(df))

# ---------------------------------------------------------------- era-adjusted z-scores
def zscores(frame, min_mp, robust):
    """z-score every feature within its season, using players with min_mp+ minutes as the reference."""
    Z = np.full((len(frame), len(FEATS)), np.nan)
    for s, idx in frame.groupby("season").groups.items():
        sub = frame.loc[idx]
        ref = sub[sub.mp >= min_mp][FEATS]
        if len(ref) < 30:
            ref = sub.nlargest(60, "mp")[FEATS]
        if robust:
            ctr = ref.median()
            sc = (ref - ctr).abs().median() * 1.4826
        else:
            ctr = ref.mean()
            sc = ref.std()
        sc = sc.replace(0, np.nan)
        Z[frame.index.get_indexer(idx)] = ((sub[FEATS] - ctr) / sc).clip(-4, 4).values
    return np.nan_to_num(Z)

SETTINGS = [(m, r) for m in (500, 1000, 1500) for r in (False, True)]
ZT = {k: zscores(df, *k) for k in SETTINGS}
BASE = (1000, False)
fi = {f: i for i, f in enumerate(FEATS)}
cat_idx = [[fi[f] for f in fs] for fs in CATS.values()]
cat_names = list(CATS.keys())

def cat_dist(Za, Zb, weights, drop=None, metric="euclid", body=True):
    """Distance per category (mean over its features), then combined across categories."""
    tot = 0.0; wsum = 0.0
    for c, (ci, w) in enumerate(zip(cat_idx, weights)):
        if not body and cat_names[c] == "Body":
            continue
        cols = [j for j in ci if j != drop] or ci
        d = Za[..., cols] - Zb[..., cols]
        if metric == "euclid":
            part = (d ** 2).mean(axis=-1)
        else:
            part = np.abs(d).mean(axis=-1)
        tot = tot + w * part; wsum += w
    tot = tot / wsum
    return np.sqrt(tot) if metric == "euclid" else tot

def cat_profile(zrow):
    return {n: float(np.mean(zrow[ci])) for n, ci in zip(cat_names, cat_idx)}

# ---------------------------------------------------------------- targets
cur_mask = ((df.season == CURRENT) & (df.mp >= 1000)).values
cur = df[cur_mask].reset_index()        # keeps original index in 'index'
cur_rows = cur["index"].values
print("current qualified players:", len(cur))

def legend_target(pid, Z, mode, age=None):
    """Prime = minutes-weighted average of ages 24-30 (1,000+ min seasons). Same-age = his season at that age."""
    s = df[(df.player_id == pid) & (df.mp >= 1000)]
    if mode == "prime":
        s = s[(s.age >= 24) & (s.age <= 30)]
        if s.empty:
            return None
        w = s.mp.values / s.mp.sum()
        return (Z[s.index.values] * w[:, None]).sum(0)
    s = s[s.age == age]
    if s.empty:
        return None
    return Z[s.index.values[0]]

def variant():
    m, r = SETTINGS[rng.integers(len(SETTINGS))]
    return dict(setting=(m, r),
                weights=rng.uniform(0.5, 1.5, len(cat_names)),
                drop=int(rng.integers(len(FEATS))) if rng.random() < 0.5 else None,
                metric="euclid" if rng.random() < 0.5 else "manhattan",
                body=bool(rng.random() < 0.8))

VARIANTS = [variant() for _ in range(N_VARIANTS)]

def run(pid, name):
    out = {"id": pid, "name": name}
    # ---------- prime mode
    Zb = ZT[BASE]
    keep = cur["player_id"].values != pid
    tgt = legend_target(pid, Zb, "prime")
    if tgt is None:
        return None
    base_d = cat_dist(Zb[cur_rows], tgt[None, :], np.ones(len(cat_names)))
    base_d = np.where(keep, base_d, np.inf)
    # robustness
    wins = np.zeros(len(cur)); top5 = np.zeros(len(cur)); ranks = []
    for v in VARIANTS:
        Z = ZT[v["setting"]]
        t = legend_target(pid, Z, "prime")
        d = cat_dist(Z[cur_rows], t[None, :], v["weights"], v["drop"], v["metric"], v["body"])
        d = np.where(keep, d, np.inf)
        order = np.argsort(d)
        wins[order[0]] += 1; top5[order[:5]] += 1
        rk = np.empty(len(d)); rk[order] = np.arange(1, len(d) + 1); ranks.append(rk)
    ranks = np.array(ranks)
    # legend's prime seasons for display
    s = df[(df.player_id == pid) & (df.mp >= 1000) & (df.age >= 24) & (df.age <= 30)]
    out["prime"] = {"seasons": f"{int(s.season.min())-1}-{str(int(s.season.min()))[-2:]} to {int(s.season.max())-1}-{str(int(s.season.max()))[-2:]}",
                    "ages": f"{int(s.age.min())}-{int(s.age.max())}",
                    "pts": round(float(np.average(s.pts_per_game, weights=s.mp)), 1),
                    "trb": round(float(np.average(s.trb_per_game, weights=s.mp)), 1),
                    "ast": round(float(np.average(s.ast_per_game, weights=s.mp)), 1),
                    "ts": round(float(np.average(s.ts_percent, weights=s.mp)) * 100, 1),
                    "profile": cat_profile(tgt)}
    order = np.argsort(base_d)
    # rank twins by robustness: top-5 share, then median rank
    med = np.median(ranks, axis=0)
    cand = np.argsort(-(top5 + 1e-3 * (len(cur) - med)))[:8]
    twins = []
    for i in cand:
        r = cur.iloc[i]
        twins.append({"name": r.player, "id": r.player_id, "team": r.team, "age": int(r.age),
                      "base_rank": int(np.where(order == i)[0][0]) + 1,
                      "sim": round(float(100 * np.exp(-base_d[i])), 1),
                      "win_pct": round(100 * wins[i] / N_VARIANTS, 1),
                      "top5_pct": round(100 * top5[i] / N_VARIANTS, 1),
                      "median_rank": float(med[i]),
                      "pts": round(float(r.pts_per_game), 1), "trb": round(float(r.trb_per_game), 1),
                      "ast": round(float(r.ast_per_game), 1), "ts": round(float(r.ts_percent) * 100, 1),
                      "profile": cat_profile(Zb[r["index"]])})
    out["twins"] = twins
    # ---------- same-age mode (baseline model only): for each current player, the legend at the same age
    same = []
    for i, r in cur.iterrows():
        if r.player_id == pid:
            continue
        t = legend_target(pid, Zb, "age", r.age)
        if t is None:
            continue
        d = float(cat_dist(Zb[r["index"]][None, :], t[None, :], np.ones(len(cat_names)))[0])
        same.append((d, r))
    same.sort(key=lambda x: x[0])
    out["same_age"] = [{"name": r.player, "team": r.team, "age": int(r.age), "sim": round(100 * np.exp(-d), 1),
                        "legend_season": int(df[(df.player_id == pid) & (df.age == r.age)].season.iloc[0]) - 1}
                       for d, r in same[:5]]
    return out

results = []
for pid, name in LEGENDS:
    r = run(pid, name)
    if r:
        results.append(r)
        t = r["twins"][0]
        print(f"{name:22s} -> {t['name']:22s} top5 {t['top5_pct']:5.1f}%  wins {t['win_pct']:5.1f}%  base#{t['base_rank']}")

# ---------------------------------------------------------------- validation: identity test
def identity_test(Z, weights, min_mp=1500, seasons=(1980, CURRENT)):
    m = ((df.mp >= min_mp) & (df.season >= seasons[0]) & (df.season <= seasons[1])).values
    sub = df[m].reset_index(drop=True); Zs = Z[m]
    pid = sub.player_id.values; ssn = sub.season.values
    hits = 0; n = 0
    multi = pd.Series(pid).map(pd.Series(pid).value_counts()).values > 1
    for i in np.where(multi)[0]:
        d = cat_dist(Zs, Zs[i][None, :], weights) if weights is not None else np.sqrt(((Zs - Zs[i]) ** 2).mean(1))
        d[i] = np.inf
        d[ssn == ssn[i]] = np.inf     # must come from a different season
        hits += pid[int(np.argmin(d))] == pid[i]; n += 1
    return hits / n, n

# naive model: raw per-game points, rebounds, assists, standardized across all seasons (no era, no categories)
raw = df[["pts_per_game", "trb_per_game", "ast_per_game"]].values
rawZ = (raw - raw.mean(0)) / raw.std(0)
def naive_identity(min_mp=1500):
    m = ((df.mp >= min_mp) & (df.season >= 1980)).values
    sub = df[m].reset_index(drop=True); Zs = rawZ[m]
    pid = sub.player_id.values; ssn = sub.season.values
    multi = pd.Series(pid).map(pd.Series(pid).value_counts()).values > 1
    hits = 0; n = 0
    for i in np.where(multi)[0]:
        d = np.sqrt(((Zs - Zs[i]) ** 2).sum(1)); d[i] = np.inf; d[ssn == ssn[i]] = np.inf
        hits += pid[int(np.argmin(d))] == pid[i]; n += 1
    return hits / n, n

naive = naive_identity()
model = identity_test(ZT[BASE], np.ones(len(cat_names)))
allstats = identity_test(ZT[BASE], None)          # same era-adjusted stats, every stat its own vote
print(f"identity test  naive 3-stat: {naive[0]:.1%}  every-stat: {allstats[0]:.1%}  category model: {model[0]:.1%}  (n={model[1]})")

# Era-bias test: how often is a player's closest match (any other player) from within 3 seasons of him?
# By chance it's the share of the population in that window. A cross-era model should sit near chance.
X = df[FEATS].values
pooled = np.nan_to_num(((X - X.mean(0)) / X.std(0)).clip(-4, 4))   # same stats, no era adjustment
def era_leak(Z, use_cats, min_mp=1500, win=3, n=2500):
    m = ((df.mp >= min_mp) & (df.season >= 1980)).values
    sub = df[m].reset_index(drop=True); Zs = Z[m]
    pid = sub.player_id.values; ssn = sub.season.values
    r = np.random.default_rng(1); near = chance = 0
    idx = r.choice(len(sub), n, replace=False)
    for i in idx:
        d = cat_dist(Zs, Zs[i][None, :], np.ones(len(cat_names))) if use_cats else np.sqrt(((Zs - Zs[i]) ** 2).mean(1))
        d[pid == pid[i]] = np.inf
        near += abs(ssn[int(np.argmin(d))] - ssn[i]) <= win
        chance += np.mean(np.abs(ssn[pid != pid[i]] - ssn[i]) <= win)
    return near / n, chance / n
leak_raw, leak_chance = era_leak(pooled, False)
leak_adj, _ = era_leak(ZT[BASE], True)
print(f"era bias  chance {leak_chance:.1%}  no adjustment {leak_raw:.1%}  era-adjusted model {leak_adj:.1%}")

meta = {"current_season": "2025-26", "n_current": int(len(cur)), "n_seasons": int(len(df)),
        "first_season": "1973-74", "variants": N_VARIANTS, "categories": cat_names,
        "identity_naive": round(naive[0] * 100, 1), "identity_model": round(model[0] * 100, 1),
        "identity_allstats": round(allstats[0] * 100, 1),
        "leak_chance": round(leak_chance * 100, 1), "leak_raw": round(leak_raw * 100, 1), "leak_adj": round(leak_adj * 100, 1),
        "leak_cut": round(100 * (leak_raw - leak_adj) / (leak_raw - leak_chance)),
        "identity_n": model[1]}
json.dump({"meta": meta, "legends": results}, open(os.path.join(OUT, "twins.json"), "w"), indent=1)
print(json.dumps(meta, indent=1))
