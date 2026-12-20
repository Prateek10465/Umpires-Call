<p align="center">
  <img src="extension/assets/brand/umpires-call-lockup.png" alt="Umpire's Call" width="380" />
</p>

# Umpire's Call — Fantasy Cricket Co-Pilot

> Existing tools tell you who to captain; we show you, inside the page where you decide, how much to trust each matchup and prove the method beats naive baselines on past seasons.

**Umpire's Call** is a Manifest V3 browser extension and Python analytics engine that turns 19 seasons of IPL ball-by-ball data (2008–2026, 1,243 matches, 295,732 deliveries) into **uncertainty-aware matchup intel** and **captain/vice-captain rankings** right inside the pages fantasy players already visit.

## Problem & User
- **Target User:** Fantasy cricket players who pick a Dream11-style XI before every match, love stats, and hate losing to friends over a bad **Captain (2x)** or **Vice-Captain (1.5x)** call.
- **Problem:** Existing fantasy tools live on separate apps or websites, show raw small-sample head-to-head numbers (e.g., "6 balls faced") as if they were reliable, and rarely publish a reproducible, leakage-free backtest.

## Tech Stack
- **Analytics & Pipeline:** Python 3.12, SQLite, NumPy, Pytest (zero heavy dependencies; runs in ~15s from a fresh clone)
- **Browser Extension:** Chrome Manifest V3, Vanilla JS, Closed Shadow DOM overlay + Offline JSON bundle (`324 KB`)
- **AI:** Grounded number-validated LLM explainer + deterministic offline template fallback + counterfactual Q&A

## How Format and Twist Shaped the Design
- **Browser Extension Format:** Because fantasy decisions happen on third-party match/squad pages, advice must appear **in-page** at the moment of decision without tab switching. Shipping a 45 MB raw CSV inside an extension is impractical, so the pipeline precomputes a compact offline JSON bundle (`extension/data/copilot_bundle.json`, covering all 74 IPL 2026 matches) and renders an isolated **closed Shadow DOM** panel so host-page CSS never breaks our UI.
- **Snowball Twist — One-Minute Experience (`docs/decisions/001-twist-60s-experience.md`):** To deliver real value within 60 seconds of opening a match, **`engine/verdict.py`** (thresholds in `config/app.json`) classifies each fixture as **`Clear Lock`**, **`Slight Edge`**, or **`Close Call`** and **drives the UI's default behavior**: *Clear Lock* lands on `Picks` with a primary **`↗ Lock & Copy`** button; *Slight Edge* adds a **`Compare #2 →`** shortcut; *Close Call* **auto-opens `Why Not?` pre-compared to `#1 vs #2`**. Both the dock and toolbar popup measure real elapsed time (`✓ Locked in Xs`) on copy.
- **Off-Season Replay → IPL 2027 Ready:** Because IPL 2027 starts in ~3–4 months (late March 2027), the extension ships all 74 completed IPL 2026 matches (all 10 franchises) with **Predicted vs. Actual** verification on `iplt20.com` archives. When IPL 2027 begins, rerunning `python pipeline/build_data.py && python pipeline/export_bundle.py` updates the same live-site extension with zero UI changes.

## Live Extension Screenshots

| Live `iplt20.com` Final (`GT vs RCB`) | Hover Popover (`Actual` inside Interval) |
|---|---|
| ![IPL 2026 Final Overlay](docs/screenshots/iplt20-final-overlay.jpg) | ![Hover Matchup Popover](docs/screenshots/iplt20-hover-popover.jpg) |

| Live `iplt20.com` (`DC vs KKR`) | Offline Demo & Live `My XI` (`11/11`) |
|---|---|
| ![DC vs KKR Overlay](docs/screenshots/iplt20-dc-kkr-overlay.jpg) | ![Mock Page My XI](docs/screenshots/mock-my-xi.jpg) |

## Evolution Since Round 1
| Area | Round 1 (`round1` tag) | Final (`final` tag) |
|---|---|---|
| **Twist Handling** | Static ranked list of top picks | **`engine/verdict.py`** + high-contrast **`LOCK IT` / `SLIGHT EDGE` / `CLOSE CALL`** card with `#1` vs `#2` edge meter and **engine-driven adaptive tab routing** (`Close Call` auto-opens `Why Not?`) |
| **Time-to-Decision** | Unmeasured | Real elapsed-time stamp (`✓ Locked in Xs`) on copy in both dock and toolbar popup |
| **Uncertainty Usage** | Passive `[low–high]` intervals | Live **`Safe | Balanced | Upside`** toggle re-ranks C/VC, verdict card, and edge meter by floor / expected / ceiling in 0 ms |
| **AI Visibility** | `captainsBrief` computed offline | Surfaced directly inside `Why Not?` with **`✓ Grounded AI`** verification badge |
| **Tests** | 14 passing | **19 passing** (added 5 unit tests in `tests/test_verdict.py`) |

## Key Features
1. **Config-Driven Fantasy Points Engine (`engine/points.py`, `config/scoring.json`):** Converts ball-by-ball deliveries into Dream11 T20 fantasy points, excluding super overs and flagging every rule with `verified: true/false` and its source.
2. **Empirical-Bayes Shrinkage Matchups (`engine/shrinkage.py`, `engine/matchups.py`):** Shrinks small-sample batter-vs-bowler cells toward the batter's baseline and displays an explicit `low` / `medium` / `high` confidence label.
3. **Captain & Vice-Captain Ranker (`engine/captain.py`):** Combines exponentially weighted recent form, shrunk career baseline, venue edge, and matchup edge into an expected-points interval `[low, high]` with inspectable `drivers`.
4. **Leakage-Free Backtest (`engine/backtest.py`):** Replays 367 IPL matches (2022–2026) using strictly pre-match data (`date < match.date`).
5. **Offline-First Shadow DOM Extension (`extension/`):** Ships a 324 KB precomputed bundle (`extension/data/copilot_bundle.json`) covering 358 active players and 1,252 matchups, injected via a closed Shadow DOM.
6. **Grounded AI Explainer & Counterfactual Q&A (`ai/`):** Validates that every number in LLM output appears in the engine's evidence packet, with deterministic offline fallback and `"Why Not X?"` comparisons.

## Leakage-Free Backtest & Empirical Data Insight
Evaluated under `ruleset_version: dream11-t20-working-2026.1` (computed from ball-by-ball data across **367 IPL matches, 2022–2026**):

| Strategy | Mean Captain Pts | At 2x (Captain) | Top-3 Hit Rate |
|---|---:|---:|---:|
| **Umpire's Call (Shrinkage + Recency + Venue)** | **68.29** | **136.58** | **20.71%** |
| Season Average Baseline | 63.02 | 126.04 | 17.44% |
| Career Average Baseline | 61.86 | 123.72 | 18.53% |
| Random Squad Pick | 53.58 | 107.16 | 11.17% |

**Data Audit Improvements (`engine/normalize.py`, `engine/points.py`, `engine/aggregates.py`):**
- Canonicalized renamed IPL stadiums (e.g. Bangalore/Bengaluru, Feroz Shah Kotla/Arun Jaitley, Motera/Narendra Modi) and franchises so venue samples aren't split.
- Credited **5,115** bye/legbye legal deliveries as bowler dot balls per Dream11 T20 rules.
- Replaced hardcoded `38.0` shrinkage prior with the empirical pre-match league mean (`~51.0` pts) and filtered rain-shortened games (`< 180` legal balls) out of recent form.
- Switched role inference to recent-era (`2023+`) batting/bowling points share, fixing mislabeled veterans (`V Kohli → BAT`, `K Rabada → BWL`, `B Kumar → BWL`, `Mohammed Siraj → BWL`).

**Small-Sample Trap Insight (`python engine/insights.py`):** Across **1,615** batter-bowler pairs with 30+ career balls, **92.6%** of extreme early matchups (`< 12` balls, SR `>= 180` or `<= 80`, `n = 515`) regressed toward the batter's baseline. Empirical-Bayes shrinkage cut out-of-sample strike-rate MAE from **46.5** to **30.3** (**34.8% error reduction**).

![Leakage-Free Backtest & Shrinkage Proof](docs/backtest_chart.svg)

## Quickstart & Reproducibility

### 1. Dataset
Place the Cricsheet-derived IPL CSVs (`matches.csv`, `match_players.csv`, `deliveries.csv`) in `data/raw/bb-ipl-9b1f59/`.  
Data credit: *Data from cricsheet.org* (ODC-By 1.0).

### 2. Build Processed Data, Run Backtest, & Export Extension Bundle
```bash
python pipeline/build_data.py
python engine/backtest.py
python engine/insights.py
python pipeline/generate_charts.py
python pipeline/export_bundle.py
pytest -v
```

### 3. Load the Chrome Extension
1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select the `extension/` folder.
3. Open `extension/mock/fantasy-page.html` (or any ESPNcricinfo / Cricbuzz match page) and hover over any player name, or click the extension icon for the Captain Ranker popup.

## Documentation & Licence
- [Round 1 Design Plan](docs/design-plan.md)
- [Competitor Analysis & Gap](docs/competitors.md)
- [Data Dictionary](docs/data-dictionary.md)
- [Limitations & Unverified Rules](docs/limitations.md)
- Code Licence: [MIT License](LICENSE) · Dataset Licence: ODC-By 1.0 (*Data from cricsheet.org*)

## Team — WHYsoCODE
- **Prateek Parag** ([@Prateek10465](https://github.com/Prateek10465)) — Solo Builder
