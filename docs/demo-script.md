# Three-Minute Evaluator Demo — Umpire's Call

## Before the demo

1. Load `extension/` as an unpacked Chrome extension and enable **Allow access to file URLs**.
2. Open `extension/mock/fantasy-page.html`. The shipped data bundle makes this demo reproducible without the raw Cricsheet files or a backend.
3. Keep the extension dock visible. If needed, drag its header away from the player list. The page labels its old fixture as an archive replay; its default roster roles are illustrative.

## Walkthrough

### 0:00–0:35 — User problem and in-page value

> "Fantasy players have little time before a match to choose a legal XI and make the highest-impact captain and vice-captain calls. Umpire's Call brings uncertainty-aware matchup evidence into that decision instead of asking players to switch to a separate stats app."

- Point out the Gujarat Titans vs Royal Challengers Bengaluru mock fixture and the player-role filters.
- Pick and unpick a player. Show the selected count, team count, role progress, and continue button update.
- Open **Pitch preview** to show the selected XI arranged by role; assign a captain and vice-captain, then return to **Player list**.

### 0:35–1:15 — Team builder and format fit

- In the Umpire's Call dock, open **My XI** and click **⚡ Auto-Pick Optimal XI**.
- Show the 11 selected players and the page footer reaching **11 of 11**. The builder respects role and seven-per-team limits; when inferred squad roles cannot meet a minimum, the dock says which minimum was relaxed.
- Optionally use **Download JSON template**, fill in provider roles, credits, and contest limits, then import it to demonstrate locally enforced credit validation.
- Point out the page's role/team counters and the model's captain/vice-captain contribution to the projected XI total.

### 1:15–2:05 — The one-minute twist

- In the dock's match selector, choose **05-17 · RR v DC**. The close-call verdict routes to **Why Not?**, pre-comparing **KL Rahul vs V Suryavanshi**.
- Switch to **05-29 · RR v GT** to show a **Clear Lock** verdict and its **Lock & Copy** action.
- Change **Safe / Balanced / Upside** to demonstrate the live floor/expected/ceiling ranking change.
- Click the verdict action. Point out the copied summary and measured **Locked in Xs** confirmation.

### 2:05–2:40 — Dataset insight and proof

- The dock's proof strip compares the model (`68.29`) with Season Average (`63.02`) and shows the small-sample trap rate (`92.6%`).
- In [the backtest chart](backtest_chart.svg), explain that the leakage-free evaluation covers **367 matches (2022–2026)** and uses only pre-match data.
- Be candid: the paired lift over Season Average is **+5.27 points**, but its 95% bootstrap interval (**`-0.06` to `10.53`**) includes zero; this is promising, not conclusive evidence of a lift.
- In [the data insight](../engine/insights.py), show the finding across **1,615 batter-bowler pairs**: **92.6%** of extreme samples under 12 balls regressed toward baseline; shrinkage reduced strike-rate MAE by **34.8%** (`46.5` to `30.3`).

### 2:40–3:00 — Honest limitations

- Roles are inferred from historical ball-by-ball data, not official fantasy-provider roles; credits and ownership are unavailable, so auto-pick cannot enforce a credit budget.
- Scoring variants and direct-hit run-outs are documented as unverified/approximated in [Limitations](limitations.md).
- Close with the reproducible commands in the README, **20 Python tests**, and the Playwright browser suite.

## Optional live-site extension

On an `iplt20.com`, ESPNcricinfo, or Cricbuzz match page, show the closed Shadow DOM dock, inline captain/vice-captain pills, and the hover matchup card. The local mock page is the deterministic fallback if a live page, network, or content policy prevents the live-site demo.
