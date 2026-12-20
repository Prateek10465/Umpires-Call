# Decision Record 001 — Snowball Twist: One-Minute Experience

- **Date:** Sun 20 Dec 2026 (post-12:45 PM IST reveal)
- **Twist:** *"One-minute experience — Deliver the value within 60 seconds of opening it."*
- **Status:** Implemented & verified on `feature/twist-60s-experience`

## Context
Fantasy players decide right before lock under time pressure. Before the twist, **Umpire's Call** already auto-detected the fixture offline in milliseconds, rendered inline pills, and showed ranked Captain/VC cards—but a first-time user still had to **interpret** the gap between `#1` and `#2` themselves to know whether to lock immediately or compare rivals.

## Design Decision (Not a Patch)
Instead of adding a timer gimmick or pop-up tutorial, we made **"value in under 60 seconds"** a first-class stage in the analytics pipeline and UI:

1. **Pure 60-second Verdict Engine (`engine/verdict.py` + `config/app.json`):**
   - Classifies every match using config-driven thresholds (`clear_lock_edge_pts: 6.0`, `slight_edge_pts: 2.5`) into three scannable states:
     - **`Clear Lock`** (edge `>= 6.0 pts` and `high` confidence)
     - **`Slight Edge`** (edge `>= 2.5 pts`, or low-confidence leader downgraded honestly)
     - **`Close Call`** (edge `< 2.5 pts` — warns the user to check `Why Not?`)
   - Attaches the single strongest grounded driver difference vs `#2` (e.g., `High conf · Venue +24.2 · Balanced`).
   - Across all **74 IPL 2026 matches**: **26 Clear Locks**, **37 Slight Edges**, **11 Close Calls**.

2. **Engine-Driven Adaptive Routing (Behavior Change, Not Just UI):**
   - `engine/verdict.py` emits `defaultTab`, `compareTarget`, and `ctaLabel`—so the card **behaves differently** depending on how urgent/close the decision is:
     - **`Clear Lock`** → opens **`Picks`** with a highlighted marigold **`↗ Lock & Copy`** CTA so you finish in ~5 seconds.
     - **`Slight Edge`** → opens **`Picks`** with an inline **`Compare #2 →`** shortcut inside the verdict banner.
     - **`Close Call`** → **automatically opens `Why Not?` pre-selected to `#1 vs #2`** so you settle the toss-up immediately without hunting through tabs.
   - A `2px` orange progress hairline tracks the 3-step 60-second flow (`Picks → Why Not? → My XI`).

3. **Real Elapsed Time-to-Decision Proof (`✓ Locked in Xs`):**
   - Both the in-page dock and the toolbar popup record `performance.now()` when a match opens and display the real measured elapsed time (`✓ Locked in 8s` / `✓ Done in 8s`) when you copy your call. No fake countdown, no API wait, zero bloat.

## Why the Architecture Absorbed This Cleanly
Because `engine/` is UI-independent and precomputed into `extension/data/copilot_bundle.json`, adding `engine/verdict.py` required only a config block (`config/app.json`), one call in `pipeline/export_bundle.py`, and a compact banner in `content.js` / `popup.js`. No backend, no API latency, no rewrite.
