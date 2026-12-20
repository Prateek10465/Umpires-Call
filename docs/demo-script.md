# 3-Minute Demo Script — Umpire's Call

1. **Hook & User (20 s):**
   > "Every fantasy cricket player fights the same battle before a match: who gets the 2x Captain and 1.5x Vice-Captain multiplier? Existing tools make you switch tabs to another app and show tiny 6-ball matchups as if they were facts."

2. **Live In-Page Moment on `iplt20.com` (60 s):**
   - Open the IPL 2026 Qualifier 2 page (`gujarat-titans-vs-rajasthan-royals`) on `iplt20.com`.
   - Point out that **Umpire's Call** auto-detected **`05-29 · RR v GT`** from the URL, date, and venue—zero tab switching.
   - Show the **inline `2x C` / `1.5x VC` pills** injected directly beside player names, and hover a player to reveal the **range bar `[low–high]`**, **phase-tagged (`PP`/`MID`/`DEATH`) shrunk matchups**, and **confidence label**.
   - Click **▶ Hear Grounded Captain's Brief** (works 100% offline; every number verified against engine output).
   - Switch to **Why Not?** to run a 1-click counterfactual comparison against `#1`, or **My XI → ⚡ Auto-Pick Optimal XI** on the mock matchday page.

3. **Data Insight & Proof (40 s):**
   - Point to the orange proof strip (`68.29` vs `63.02` vs `92.6%`) and `docs/backtest_chart.svg`:
     - Across **367 IPL matches (2022–2026)** using strictly pre-match data, our model averages **68.29 pts** (**136.58** at 2x) vs **63.02** (Season Avg) and **53.58** (Random).
     - Across **1,615 batter-bowler pairs**, **92.6%** of extreme `< 12`-ball samples (`SR ≥ 180` or `≤ 80`) regressed toward baseline; empirical-Bayes shrinkage cuts SR MAE by **34.8%** (`46.5 → 30.3`).

4. **Honesty, Architecture & Twist Readiness (30 s):**
   - Config-driven scoring (`config/scoring.json` with `verified` flags), canonicalized venues/teams, recent-era (`2023+`) role inference, **14/14 passing tests**, and a `436 KB` offline bundle inside a closed Shadow DOM.
   - Mention how the **Snowball Twist** was absorbed architecturally (`docs/decisions/`).

5. **Limitations & Next Steps (20 s):**
   - Direct-hit vs indirect run-out approximation (`+6`), no credit/ownership % in dataset, unverified scoring variants flagged transparently, remote headshot SVG fallback.
   - Next: live playing-XI API integration, Monte Carlo win-probability simulation, and credit-cap ILP optimizer.
