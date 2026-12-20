# 3-Minute Demo Script — Umpire's Call

1. **Hook & User (20 s):**
   > "Every fantasy cricket player fights the same battle before a match: who gets the 2x Captain and 1.5x Vice-Captain multiplier? Existing tools make you switch tabs to another app and show tiny 6-ball matchups as if they were facts."

2. **Live In-Page Moment on `iplt20.com` (60 s):**
   - Open the IPL 2026 Qualifier 2 page (`gujarat-titans-vs-rajasthan-royals`) on `iplt20.com`.
   - Point out that **Umpire's Call** auto-detected **`05-29 · RR v GT`** from the URL, date, and venue—zero tab switching.
   - Show the **inline `2x C` / `1.5x VC` pills** injected directly beside player names, and hover a player to reveal the **range bar `[low–high]`**, **phase-tagged (`PP`/`MID`/`DEATH`) shrunk matchups**, and **confidence label**.
   - Click **↗ Share Card** to copy a WhatsApp/Discord-ready captaincy summary for your league group.
   - Switch to **Why Not?** to run a 1-click counterfactual comparison against `#1`, or **My XI → ⚡ Auto-Pick Optimal XI** on the mock matchday page.

3. **Data Insight & Proof (40 s):**
   - Point to the orange proof strip (`68.29` vs `63.02` vs `92.6%`) and `docs/backtest_chart.svg`:
     - Across **367 IPL matches (2022–2026)** using strictly pre-match data, our model averages **68.29 pts** (**136.58** at 2x) vs **63.02** (Season Avg) and **53.58** (Random).
     - Across **1,615 batter-bowler pairs**, **92.6%** of extreme `< 12`-ball samples (`SR ≥ 180` or `≤ 80`) regressed toward baseline; empirical-Bayes shrinkage cuts SR MAE by **34.8%** (`46.5 → 30.3`).

4. **Snowball Twist — One-Minute Experience (30 s):**
   - Switch between **`2026-05-29 · RR v GT`** (`LOCK IT` → lands on `Picks` with orange **`↗ Lock & Copy`**) and **`2026-05-24 · DC v KKR`** (`CLOSE CALL` → **automatically opens `Why Not?` comparing `KL Rahul vs C Green`**, plus the **`✓ Grounded AI`** rationale!).
   - Flip **`Safe | Balanced | Upside`** to show uncertainty intervals **live-re-ranking** the C/VC and verdict bar in 0 ms (small-league floor vs Grand League ceiling).
   - Click **`↗ Lock & Copy`** and point to **`✓ Locked in Xs`**: *"The twist drives both the engine and the flow—26 Clear Locks, 37 Slight Edges, 11 Close Calls across all 74 IPL 2026 matches, 19/19 tests passing."*

5. **Limitations & Next Steps (20 s):**
   - Direct-hit vs indirect run-out approximation (`+6`), no credit/ownership % in dataset, unverified scoring variants flagged transparently, remote headshot SVG fallback.
   - Next: live playing-XI API integration, Monte Carlo win-probability simulation, and credit-cap ILP optimizer.
