"""
4th-Down Decision Bot
=====================
Should they have gone for it? A win-probability model built on every NFL play since 2006,
used to grade every 4th-down call: go for it, kick the field goal, or punt.

Data: nflverse play-by-play (github.com/nflverse/nflverse-data), seasons 2006 onward.

Pieces
1. Win probability (WP): chance the team with the ball wins, from score, clock, field position,
   down and distance, timeouts and the pre-game point spread. Gradient-boosted trees.
2. Conversion: chance a go-for-it attempt gains the first down, from distance, field position,
   season and spread (trained on 3rd and 4th downs, with a 4th-down flag).
3. Field goal: chance of a make by kick distance and season.
4. Punt: where the opponent starts after a punt from each spot (league averages).
5. Decision: WP after each option, weighted by its outcomes. The best option is the call;
   the gap between what a coach did and the best option is the win probability left on the table.

Validation: the WP and conversion models are trained on 2006-2021 and checked on 2022 onward
(seasons they never saw) for calibration, then refit on everything for the grades.
"""
import glob, json, os, sys
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.linear_model import LogisticRegression

DATA = sys.argv[1] if len(sys.argv) > 1 else "/tmp/nfl"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
os.makedirs(OUT, exist_ok=True)

COLS = ["season", "week", "game_id", "season_type", "home_team", "away_team", "posteam", "defteam",
        "down", "ydstogo", "yardline_100", "game_seconds_remaining", "half_seconds_remaining", "qtr",
        "score_differential", "posteam_timeouts_remaining", "defteam_timeouts_remaining", "spread_line",
        "result", "play_type", "fourth_down_converted", "fourth_down_failed", "third_down_converted",
        "field_goal_result", "kick_distance", "return_yards", "touchback", "home_coach", "away_coach",
        "yards_gained", "touchdown", "td_team", "qb_kneel", "qb_spike", "desc", "wp", "vegas_wp"]

files = sorted(glob.glob(os.path.join(DATA, "pbp_*.parquet")))
df = pd.concat([pd.read_parquet(f, columns=COLS) for f in files], ignore_index=True)
df = df[df.posteam.notna() & df.down.notna() & df.yardline_100.notna() & df.game_seconds_remaining.notna()].copy()
df["home"] = (df.posteam == df.home_team).astype(int)
df["spread"] = np.where(df.home == 1, df.spread_line, -df.spread_line)  # + = posteam favored
df["spread"] = df.spread.fillna(0)
df["second_half"] = (df.qtr >= 3).astype(int)
for c in ["posteam_timeouts_remaining", "defteam_timeouts_remaining"]:
    df[c] = df[c].fillna(3)
print("plays:", len(df), "seasons:", df.season.min(), "-", df.season.max())

# ---------------------------------------------------------------- 1. win probability
WP_FEATS = ["score_differential", "game_seconds_remaining", "half_seconds_remaining", "second_half", "down",
            "ydstogo", "yardline_100", "posteam_timeouts_remaining", "defteam_timeouts_remaining", "spread", "diff_time"]

def add_diff_time(x):
    x = x.copy()
    x["diff_time"] = x.score_differential / np.sqrt(x.game_seconds_remaining.clip(lower=1) / 60 + 1)
    return x

wpd = df[df.result.notna() & (df.result != 0)].copy()
wpd["win"] = np.where(wpd.home == 1, wpd.result > 0, wpd.result < 0).astype(int)
wpd = add_diff_time(wpd)

def fit_wp(d):
    m = HistGradientBoostingClassifier(max_iter=400, learning_rate=0.08, max_leaf_nodes=48, min_samples_leaf=200,
                                       monotonic_cst=[1, 0, 0, 0, -1, -1, -1, 1, -1, 1, 1], random_state=7)
    return m.fit(d[WP_FEATS], d.win)

def calib(p, y, bins=10):
    edges = np.linspace(0, 1, bins + 1); out = []
    for lo, hi in zip(edges[:-1], edges[1:]):
        m = (p >= lo) & (p < hi)
        if m.sum() > 200:
            out.append({"pred": round(float(p[m].mean()) * 100, 1), "actual": round(float(y[m].mean()) * 100, 1), "n": int(m.sum())})
    return out

train, test = wpd[wpd.season <= 2021], wpd[wpd.season >= 2022]
wp_tmp = fit_wp(train)
p = wp_tmp.predict_proba(test[WP_FEATS])[:, 1]
brier = float(np.mean((p - test.win) ** 2))
ref = test.vegas_wp.notna() & test.wp.notna()
brier_ref = float(np.mean((test.vegas_wp[ref] - test.win[ref]) ** 2))
brier_ref_novegas = float(np.mean((test.wp[ref] - test.win[ref]) ** 2))
brier_mine_same = float(np.mean((p[ref.values] - test.win[ref]) ** 2))
wp_cal = calib(p, test.win.values)
print(f"WP holdout Brier {brier:.4f} | same plays: mine {brier_mine_same:.4f}, nflfastR vegas {brier_ref:.4f}, nflfastR plain {brier_ref_novegas:.4f}")
WP = fit_wp(wpd)

# ---------------------------------------------------------------- 2. conversion
att = df[(df.down.isin([3, 4])) & df.play_type.isin(["run", "pass"]) & (df.qb_kneel != 1) & (df.qb_spike != 1)].copy()
att["conv"] = np.where(att.down == 4, att.fourth_down_converted == 1, att.third_down_converted == 1) | (att.touchdown == 1) & (att.td_team == att.posteam)
att["conv"] = att.conv.astype(int)
att["is4"] = (att.down == 4).astype(int)
CV_FEATS = ["ydstogo", "yardline_100", "season", "spread", "is4"]
def fit_cv(d):
    return HistGradientBoostingClassifier(max_iter=250, learning_rate=0.06, min_samples_leaf=300,
                                          monotonic_cst=[-1, 0, 0, 1, 0], random_state=7).fit(d[CV_FEATS], d.conv)
cv_tmp = fit_cv(att[att.season <= 2021])
t4 = att[(att.season >= 2022) & (att.is4 == 1)]
pc = cv_tmp.predict_proba(t4[CV_FEATS])[:, 1]
cv_cal = calib(pc, t4.conv.values, bins=10)
cv_overall = (round(float(pc.mean()) * 100, 1), round(float(t4.conv.mean()) * 100, 1), int(len(t4)))
print("conversion holdout predicted vs actual:", cv_overall)
CV = fit_cv(att)
# yards to the new spot when converted, by distance
conv_gain = att[att.conv == 1].assign(d=att.ydstogo.clip(upper=15)).groupby("d").yards_gained.mean().to_dict()

# ---------------------------------------------------------------- 3. field goals
fg = df[df.play_type == "field_goal"].copy()
fg["make"] = (fg.field_goal_result == "made").astype(int)
fg["dist"] = fg.yardline_100 + 17
fgm = LogisticRegression(max_iter=1000).fit(np.c_[fg.dist, fg.dist ** 2 / 100, fg.season - 2016], fg.make)
def p_fg(yl, season):
    d = np.asarray(yl, float) + 17
    p = fgm.predict_proba(np.c_[d, d ** 2 / 100, np.full_like(d, season - 2016)])[:, 1]
    return np.where(d > 68, 0.0, p)

# ---------------------------------------------------------------- 4. punts
pu = df[(df.play_type == "punt") & df.kick_distance.notna()].copy()
pu["opp_yl"] = np.where(pu.touchback == 1, 80, 100 - (pu.yardline_100 - pu.kick_distance + pu.return_yards.fillna(0)))
pu["opp_yl"] = pu.opp_yl.clip(1, 99)
punt_curve = pu[pu.season >= 2016].groupby(pu.yardline_100.round()).opp_yl.mean()
punt_curve = punt_curve.reindex(range(1, 100)).interpolate().bfill().ffill()
def punt_opp_yl(yl):
    return punt_curve.loc[np.clip(np.round(yl).astype(int), 1, 99)].values

def kickoff_yl(season):          # where the receiving team usually starts after a score (yardline_100)
    return 75 if season < 2024 else (70 if season == 2024 else 65)

# ---------------------------------------------------------------- 5. decision engine
def wp_of(state):
    """state: DataFrame in the WP_FEATS frame of the team that will have the ball. Handles game end."""
    s = add_diff_time(state)
    p = WP.predict_proba(s[WP_FEATS])[:, 1]
    over = s.game_seconds_remaining <= 0
    p = np.where(over, np.where(s.score_differential > 0, 1, np.where(s.score_differential < 0, 0, 0.5)), p)
    return p

def flip(base, yl, diff_add, secs, first_and_ten=True):
    """Opponent's ball: their view of the game. diff_add is points the current team just added."""
    o = pd.DataFrame({
        "score_differential": -(base.score_differential.values + diff_add),
        "game_seconds_remaining": (base.game_seconds_remaining.values - secs).clip(min=0),
        "half_seconds_remaining": (base.half_seconds_remaining.values - secs).clip(min=0),
        "second_half": base.second_half.values,
        "down": 1, "ydstogo": np.minimum(10, yl), "yardline_100": yl,
        "posteam_timeouts_remaining": base.defteam_timeouts_remaining.values,
        "defteam_timeouts_remaining": base.posteam_timeouts_remaining.values,
        "spread": -base.spread.values})
    return 1 - wp_of(o)

def evaluate(b):
    """b: 4th-down situations (one row each). Returns WP for go, field goal and punt."""
    b = b.reset_index(drop=True)
    season = int(b.season.iloc[0]) if b.season.nunique() == 1 else None
    yl = b.yardline_100.values.astype(float); ytg = b.ydstogo.values.astype(float)
    # --- go for it
    pc = CV.predict_proba(b.assign(is4=1)[CV_FEATS])[:, 1]
    gain = np.array([conv_gain.get(min(int(y), 15), y + 3) for y in ytg])
    new_yl = yl - np.maximum(gain, ytg)
    td = new_yl <= 0
    keep = pd.DataFrame({"score_differential": b.score_differential.values,
                         "game_seconds_remaining": (b.game_seconds_remaining.values - 6).clip(min=0),
                         "half_seconds_remaining": (b.half_seconds_remaining.values - 6).clip(min=0),
                         "second_half": b.second_half.values, "down": 1,
                         "ydstogo": np.minimum(10, np.maximum(new_yl, 1)), "yardline_100": np.maximum(new_yl, 1),
                         "posteam_timeouts_remaining": b.posteam_timeouts_remaining.values,
                         "defteam_timeouts_remaining": b.defteam_timeouts_remaining.values, "spread": b.spread.values})
    ko = np.array([kickoff_yl(s) for s in b.season.values])
    wp_conv = np.where(td, flip(b, ko, 7, 6), wp_of(keep))
    wp_fail = flip(b, np.clip(100 - yl, 1, 99), 0, 6)
    wp_go = pc * wp_conv + (1 - pc) * wp_fail
    # --- field goal
    pf = np.concatenate([p_fg(yl[i:i + 1], s) for i, s in enumerate(b.season.values)])
    wp_make = flip(b, ko, 3, 5)
    wp_miss = flip(b, np.clip(100 - (yl + 7), 1, 99), 0, 5)
    wp_fg = pf * wp_make + (1 - pf) * wp_miss
    # --- punt
    wp_punt = flip(b, punt_opp_yl(yl), 0, 8)
    return pd.DataFrame({"wp_go": wp_go, "wp_fg": wp_fg, "wp_punt": wp_punt, "p_conv": pc, "p_fg": pf})

# ---------------------------------------------------------------- grade every 4th down
fd = df[(df.down == 4) & df.play_type.isin(["run", "pass", "punt", "field_goal"]) & (df.qb_kneel != 1) & (df.qb_spike != 1)].copy()
fd["choice"] = fd.play_type.map({"run": "go", "pass": "go", "punt": "punt", "field_goal": "fg"})
fd = fd[fd.half_seconds_remaining > 120]                # the last 2:00 of a half is clock management, a different problem
fd["coach"] = np.where(fd.home == 1, fd.home_coach, fd.away_coach)
ev = pd.concat([evaluate(g).set_index(g.index) for _, g in fd.groupby("season")])
fd = fd.join(ev)
opts = fd[["wp_go", "wp_fg", "wp_punt"]].fillna(-1).values
best_i = opts.argmax(1)
fd["best"] = np.array(["go", "fg", "punt"])[best_i]
srt = np.sort(opts, 1)
fd["margin"] = srt[:, -1] - srt[:, -2]
fd["wp_chosen"] = np.choose(fd.choice.map({"go": 0, "fg": 1, "punt": 2}).values, opts.T)
fd["lost"] = (opts.max(1) - fd.wp_chosen).clip(lower=0)
CLEAR = 0.02                                             # a clear call: the best option is 2+ WP points better
fd["clear_go"] = (fd.best == "go") & (fd.margin >= CLEAR)
print("graded 4th downs:", len(fd))

# league trend
trend = []
for s, g in fd.groupby("season"):
    cg = g[g.clear_go]
    trend.append({"season": int(s), "fourth_downs": int(len(g)), "clear_go": int(len(cg)),
                  "went_when_clear": round(float((cg.choice == "go").mean()) * 100, 1),
                  "go_rate": round(float((g.choice == "go").mean()) * 100, 1),
                  "wins_lost_per_team": round(float(g.lost.sum() / g.posteam.nunique()), 2),
                  "games": int(g.game_id.nunique())})
print(pd.DataFrame(trend).to_string())

# coaches (2018 onward, 250+ decisions)
rec = fd[fd.season >= 2018]
coach = rec.groupby("coach").agg(decisions=("choice", "size"), games=("game_id", "nunique"),
                                 clear_go=("clear_go", "sum"),
                                 went=("clear_go", lambda s: int(((rec.loc[s.index, "choice"] == "go") & s).sum())),
                                 lost=("lost", "sum"), seasons=("season", lambda s: f"{s.min()}-{str(s.max())[-2:]}"))
coach = coach[coach.decisions >= 250].copy()
coach["follow_pct"] = (100 * coach.went / coach.clear_go).round(1)
coach["wp_lost_per_game"] = (100 * coach.lost / coach.games).round(2)
coach["wins_lost_per_17"] = (coach.lost / coach.games * 17).round(2)
coach = coach.sort_values("wp_lost_per_game")
print(coach[["seasons", "decisions", "follow_pct", "wp_lost_per_game", "wins_lost_per_17"]].to_string())

# teams, current season
cur_season = int(fd.season.max())
cur = fd[fd.season == cur_season]
team = cur.groupby("posteam").agg(decisions=("choice", "size"), games=("game_id", "nunique"), lost=("lost", "sum"),
                                  clear_go=("clear_go", "sum"),
                                  went=("clear_go", lambda s: int(((cur.loc[s.index, "choice"] == "go") & s).sum())))
team["follow_pct"] = (100 * team.went / team.clear_go.replace(0, np.nan)).round(1)
team["wins_lost"] = team.lost.round(2)
team = team.sort_values("wins_lost")

# biggest calls the wrong way, last 3 seasons
pre = fd[["wp_go", "wp_fg", "wp_punt"]].max(1)
bad = fd[(fd.season >= cur_season - 2) & (fd.choice != fd.best) & (pre.between(0.05, 0.95))].nlargest(12, "lost")
def sit(r):
    side = "own" if r.yardline_100 > 50 else "opp"
    yd = int(100 - r.yardline_100) if r.yardline_100 > 50 else int(r.yardline_100)
    q = int(r.qtr); qs = r.game_seconds_remaining - (4 - min(q, 4)) * 900 if q <= 4 else r.game_seconds_remaining
    clock = f"{int(qs // 60)}:{int(qs % 60):02d}"
    lead = int(r.score_differential)
    return f"4th & {int(r.ydstogo)} at the {side} {yd}, {clock} left in {'Q' + str(q) if q <= 4 else 'overtime'}, {'up ' + str(lead) if lead > 0 else ('down ' + str(-lead) if lead < 0 else 'tied')}"
NAMES = {"go": "go for it", "fg": "kick the field goal", "punt": "punt"}
blunders = [{"season": int(r.season), "week": int(r.week), "team": r.posteam, "opp": r.defteam, "coach": r.coach,
             "situation": sit(r), "did": NAMES[r.choice], "should": NAMES[r.best],
             "wp_lost": round(float(r.lost) * 100, 1),
             "wp": {k: (None if pd.isna(r[f'wp_{k}']) else round(float(r[f'wp_{k}']) * 100, 1)) for k in ["go", "fg", "punt"]},
             "p_conv": round(float(r.p_conv) * 100, 1)} for _, r in bad.iterrows()]

# ---------------------------------------------------------------- decision chart grid
SCORES = [-7, -3, 0, 3, 7]
TIMES = [("1st quarter", 3300, 1500, 0), ("3rd quarter", 1500, 1500, 1), ("4th, 10:00 left", 600, 600, 1),
         ("4th, 5:00 left", 300, 300, 1), ("4th, 2:00 left", 120, 120, 1)]
DISTS = list(range(1, 11)) + [15]
YLS = list(range(1, 91))
grid = {}
for sd in SCORES:
    for label, gs, hs, sh in TIMES:
        rows = [{"season": cur_season, "score_differential": sd, "game_seconds_remaining": gs, "half_seconds_remaining": hs,
                 "second_half": sh, "down": 4, "ydstogo": min(d, y), "yardline_100": y, "posteam_timeouts_remaining": 3,
                 "defteam_timeouts_remaining": 3, "spread": 0.0} for y in YLS for d in DISTS if d <= max(y, 1) or d == 1]
        g = pd.DataFrame(rows)
        e = evaluate(g)
        o = e[["wp_go", "wp_fg", "wp_punt"]].fillna(-1).values
        bi = o.argmax(1); ss = np.sort(o, 1); mg = ss[:, -1] - ss[:, -2]
        cells = {}
        for (_, r), b_, m_, wp in zip(g.iterrows(), bi, mg, o):
            cells[f"{int(r.yardline_100)}_{int(r.ydstogo)}"] = ["G", "F", "P"][b_] + str(int(round(m_ * 1000)))
        grid[f"{sd}|{label}"] = cells
times_meta = [t[0] for t in TIMES]

# ---------------------------------------------------------------- write
meta = {"seasons": f"{int(df.season.min())}-{cur_season}", "plays": int(len(df)), "graded": int(len(fd)),
        "current_season": cur_season, "clear_threshold": CLEAR * 100,
        "wp_brier": round(brier, 4), "wp_brier_nflfastr": round(brier_ref, 4), "wp_brier_nflfastr_plain": round(brier_ref_novegas, 4), "wp_brier_mine_same": round(brier_mine_same, 4),
        "wp_calibration": wp_cal, "conv_calibration": cv_cal, "conv_overall": cv_overall,
        "holdout": "2022 onward (trained on 2006-2021)"}
out = {"meta": meta, "trend": trend,
       "coaches": coach.reset_index()[["coach", "seasons", "decisions", "games", "follow_pct", "wp_lost_per_game", "wins_lost_per_17"]].to_dict("records"),
       "teams": team.reset_index()[["posteam", "decisions", "games", "follow_pct", "wins_lost"]].rename(columns={"posteam": "team"}).to_dict("records"),
       "blunders": blunders, "grid": grid, "scores": SCORES, "times": times_meta, "dists": DISTS}
json.dump(out, open(os.path.join(OUT, "fourth_down.json"), "w"), separators=(",", ":"), default=float)
print(json.dumps(meta, indent=1)[:1500])
