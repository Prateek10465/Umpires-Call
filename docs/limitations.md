# Limitations & Honest Caveats

1. **Unverified Scoring Values:** Platform scoring pages disagree across variants. In `config/scoring.json`, values marked `"verified": false` (such as boundary `+4`, six `+6`, wicket `+30`, and some economy/strike-rate tiers) are working values that should be confirmed against the live Dream11 rules page or participant guide.
2. **Direct-Hit Run-Outs:** `deliveries.csv` records at most one `fielder` per run-out and does not distinguish direct hits (`+12`) from indirect run-outs (`+6`). All run-outs are approximated as indirect (`+6`).
3. **No Player Roles, Credits, or Ownership %:** The dataset does not contain Dream11 roles (`WK`/`BAT`/`AR`/`BWL`), credit values, or contest ownership percentages. Roles in the extension bundle are inferred heuristically from career balls faced, balls bowled, and stumpings; credit-cap optimization and low-ownership differential picks are omitted unless supplied by a page.
4. **No External Player IDs:** The raw CSVs contain Cricsheet short names (`V Kohli`, `JJ Bumrah`) without `key_cricinfo` or `key_cricbuzz`. Live-site matching relies on exact/substring name matching against `players` keys.
5. **Small-Sample Matchups:** Even with empirical-Bayes shrinkage, rare batter-vs-bowler pairs have `low` confidence (`< 12` balls). The UI surfaces this explicitly rather than hiding it.
6. **Impact Player Era (2023+):** `match_players.csv` may list 12 players per team in Impact Player matches; all listed players receive the `+4` starting XI bonus in the backtest.
