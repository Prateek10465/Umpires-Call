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

2. **Zero-Click Instant Answer in Dock & Popup:**
   - The verdict banner sits **above** the `2x C` / `1.5x VC` portraits so the user gets their call in the first **5 seconds** of opening the page—no login, no backend wait, no tab switch.
   - A `2px` orange progress hairline tracks the 3-step 60-second flow inside our existing minimal 3 tabs: **`Picks` (0–20s Lock) → `Why Not?` (20–40s Verify) → `My XI` (40–60s Build)**.
   - Upgraded the action button to **`↗ Copy 60s Call`**, giving a clipboard-ready summary (Verdict + `2x C` + `1.5x VC` + proof) in one click.

3. **Zero Bloat Kept:**
   - Preserved the minimal `332px` card, 3 tabs, zero inline event handlers (strict MV3 CSP), and offline precomputed bundle (`1.11 MB`, all 74 IPL 2026 matches).

## Why the Architecture Absorbed This Cleanly
Because `engine/` is UI-independent and precomputed into `extension/data/copilot_bundle.json`, adding `engine/verdict.py` required only a config block (`config/app.json`), one call in `pipeline/export_bundle.py`, and a compact banner in `content.js` / `popup.js`. No backend, no API latency, no rewrite.
