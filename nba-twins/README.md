# NBA Statistical Twins

Which player in today's NBA is the closest statistical match to the all-time greats?

**Live page:** https://peterduonggg.github.io/nba-twins/

## What it does

Pick a legend (Jordan, Magic, Bird, Dirk, Hakeem, Shaq, Duncan, Kobe, LeBron, Curry) and the page shows which current players (1,000+ minutes in 2025-26) are the closest match to his prime, category by category, and how often each answer holds up across 3,000 versions of the model. A second view compares every current player with the legend **at the same age**, to show who is tracking his path right now.

## How it works

1. **One row per player-season** from Basketball Reference (players traded mid-season use their combined row), NBA only, 1973-74 onward.
2. **Era adjustment.** Every stat becomes a z-score against the players in the same season, so a 1988 stat line and a 2026 stat line are each measured against their own league.
3. **One vote per category.** Stats are grouped into eight categories: scoring volume (points per 100, usage), efficiency (true shooting), shot profile (3-point and free-throw rates), playmaking (assist and turnover rates), rebounding, defense (steal and block rates, DBPM), impact (OBPM) and body (height, weight). Related stats can't outvote everything else.
4. **Distance** from the legend's prime (minutes-weighted average of his 1,000-minute seasons at ages 24 to 30) to each current player's 2025-26 season.
5. **Robustness.** 3,000 model variants change the minutes cutoff for the reference group (500 / 1,000 / 1,500), the scaling (standard deviation or median-based), the distance (Euclidean or Manhattan), category weights (0.5x to 1.5x), drop a random stat half the time, and leave out body 20% of the time. Twins are ranked by how often they stay in the top five, not by winning one model.

## How I know it's right

**Era bias.** How often is a player's closest match (any other player) someone from within three seasons of him? By chance it's 14.4%. With the same stats and no era adjustment it's 30.1%: the model is matching eras, not players. With era adjustment it's 20.6%, which cuts that bias by about 60%.

**Style (identity test).** If the features capture how someone plays, a player's closest season in history should usually be another season of his own. Across 7,769 seasons since 1980 (1,500+ minutes): 47.6% for this model, 4.8% for raw points, rebounds and assists. Giving each category one vote costs a little here (50.0% when every stat votes on its own); that's a deliberate trade so scoring can't outvote body and defense. Note this test can't validate era adjustment by itself: unadjusted stats score higher on it (60.8%) precisely because era is a shared cue, which is what the era-bias test catches.

## Limits

- Turnovers and usage weren't tracked until 1977-78, so Kareem's prime, Wilt and Russell are left out.
- Box-score stats can't see off-ball defense.
- A twin is a match in style and production, not a prediction of a Hall of Fame career.

## Run it

```
git clone https://github.com/sumitrodatta/bball-reference-datasets
python3 model.py bball-reference-datasets/Data   # writes out/twins.json (about a minute)
python3 build_page.py                             # writes index.html with the data embedded
```

Python 3.9+, pandas and numpy.

Data: Basketball Reference season tables, compiled by [sumitrodatta/bball-reference-datasets](https://github.com/sumitrodatta/bball-reference-datasets). Built by Peter Duong with Claude.
