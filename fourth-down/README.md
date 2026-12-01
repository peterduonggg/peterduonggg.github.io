# 4th-Down Decision Bot

Should they have gone for it? A win-probability model built on every NFL play since 2006, used to grade every 4th-down call: go for it, kick the field goal, or punt.

**Live page:** https://peterduonggg.github.io/github.io/fourth-down/

## How it works

Four models feed one decision:

1. **Win probability**: gradient-boosted trees (scikit-learn) on ~830,000 plays. Inputs: score, time left in the game and half, down, distance, field position, both teams' timeouts and the pre-game point spread. Monotonic constraints build in football logic: a bigger lead, better field position, a shorter distance or an earlier down can never lower win probability.
2. **Conversion**: the chance of gaining the first down, from distance, field position, season and spread (trained on 3rd and 4th downs, with a 4th-down flag).
3. **Field goal**: chance of a make by kick distance and season (logistic regression).
4. **Punt**: where the opponent starts after a punt from each spot (league averages since 2016).

Each option's win probability is the weighted average of its outcomes (convert or fail, make or miss, punt). The best option is the call, and the gap between the coach's choice and the best option is the win probability left on the table. A call is "clear" when the best option beats the next by 2+ points. The final two minutes of each half are left out: that's clock management.

## How I know it's right

Trained on 2006-2021, tested on 2022 onward:

- Win probability: Brier score 0.156 on unseen seasons, within 0.003 of nflfastR's Vegas-adjusted model (0.154) and better than nflfastR without Vegas (0.170). Calibrated within about 2 points in every decile.
- Conversion: on 3,853 unseen 4th-down attempts it predicted a 53.8% conversion rate; the real rate was 53.9%.

## Findings

- Coaches went for it in 22% of clear go-for-it spots in 2006 and 54% in 2025.
- The average team still gives away about 0.6 wins a season on 4th downs.
- Since 2018, Sean McDermott and Nick Sirianni give up the least win probability per game; Mike Tomlin and Jim Harbaugh the most.

## Limits

Average offense, kicker and punter are assumed, so a great short-yardage team should go even more often. The chart uses current kickoff rules and evenly matched teams with all timeouts.

## Run it

```
# download nflverse play-by-play parquet files (play_by_play_2006.parquet ... ) into ./data
#   https://github.com/nflverse/nflverse-data/releases/tag/pbp
pip install pandas pyarrow scikit-learn
python3 model.py ./data     # writes out/fourth_down.json (about a minute)
python3 build_page.py       # writes index.html with the data embedded
```

Data: nflverse play-by-play. Built by Peter Duong with Claude.
