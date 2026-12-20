# Round 1 Design Plan — Umpire's Call

> Historical Round 1 snapshot. Bundle size, match coverage, and final evaluation evidence have since evolved; use the root README and `docs/demo-script.md` for the current final-product figures and demo steps.

## 1. Project Clarity & Flow (30 pts)
- **User:** Fantasy cricket player picking a Dream11-style team before each match. Their highest-leverage decision is choosing **Captain (2x)** and **Vice-Captain (1.5x)**.
- **User Flow:**
  1. The user opens a match preview / squad page (or our bundled `extension/mock/fantasy-page.html`).
  2. The **Umpire's Call** Manifest V3 extension injects a closed Shadow DOM co-pilot panel showing the top Captain/VC picks with expected-points intervals `[low, high]` and confidence badges (`high` / `medium` / `low`).
  3. Hovering any player name displays shrunk matchup & form drivers without leaving the page.
  4. Clicking the popup or asking "Why not X as captain?" returns a grounded explanation built strictly from engine outputs.
- **Architecture:** `raw CSVs` -> `pipeline/build_data.py` -> `ipl.sqlite` -> `engine/` (pure, tested Python modules) -> `pipeline/export_bundle.py` -> `extension/data/copilot_bundle.json` (324 KB offline bundle).

## 2. Novelty (30 pts)
We do **not** claim to have invented AI captain pickers or matchup stats. Instead, our defensible novelty is the combination of five verifiable properties:
1. **In-page delivery** on the sites users already browse (modeled on FantasyPros' US fantasy football overlay; we found no cricket equivalent for Indian fantasy workflows).
2. **Uncertainty-aware matchups:** Empirical-Bayes shrinkage (`engine/shrinkage.py`) pulls tiny samples (e.g., 6 balls) toward the batter's baseline, paired with explicit confidence labels, phase tags (`PP` / `MID` / `DEATH`), and expected-points intervals. On 1,615 IPL batter-bowler pairs (`engine/insights.py`), **92.6%** of extreme `< 12`-ball samples regressed toward baseline, and shrinkage cut SR MAE by **34.8%** (`46.5` -> `30.3`).
3. **Reproducible, leakage-free backtest (`engine/backtest.py`):** Evaluates 367 matches (2022–2026) using strictly pre-match data (`date < match.date`), beating Season Average (`68.29` vs `63.02` pts/match, `20.71%` vs `17.44%` top-3 hit rate) and Random (`53.58` pts/match).
4. **Grounded, validated AI explanations (`ai/explain.py`):** Every number in LLM output is checked against the engine's evidence packet; ungrounded outputs fall back to deterministic templates, paired with interactive `"Why Not X?"` counterfactuals.
5. **Transparent, versioned scoring (`config/scoring.json`):** Every rule carries `verified: true/false` and its source.

## 3. Existing Work & Gap (20 pts)
See [docs/competitors.md](competitors.md) for the full table. In summary:
- **Statz, CricAI, CricInclusive, Quick Cricket Stats:** Live on separate apps/sites/Telegram, not inside the user's browsing flow; we did not see small-sample shrinkage or a rerunnable, leakage-free backtest.
- **ESPNcricinfo compare / Cricinfo Tweaks:** Show raw head-to-head numbers without shrinkage or fantasy-points translation.
- **Prior art we build on:** FanCric (arXiv 2410.01307), Dream11 RL paper (arXiv 2412.19215), and 2026 empirical-Bayes cricket shrinkage literature.

## 4. Combo Integration (20 pts)
The hardest challenge in combining **295K+ ball-by-ball rows + fantasy player + browser extension** is delivering fast, trustworthy, uncertainty-aware advice inside third-party pages without shipping a 45 MB CSV or a backend server:
- **Offline precomputation:** `pipeline/export_bundle.py` distills 295,732 deliveries into a `375 KB` JSON bundle (`358` active players with recent-era roles, `1,252` shrunk phase-tagged matchups, `6` IPL 2026 matches with canonical venue profiles, and full-name alias matching).
- **CSS & CSP isolation:** Closed Shadow DOM prevents host page styles from breaking the overlay; zero inline event handlers (`addEventListener` only) keeps it strictly MV3 CSP compliant.
- **Twist readiness:** Scoring rules (`config/scoring.json`), model weights (`config/app.json`), and UI templates are decoupled from `engine/`, allowing rapid adaptation when the Snowball Twist is revealed.
