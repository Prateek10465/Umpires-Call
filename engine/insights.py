"""Compute empirical small-sample matchup regression insight from IPL deliveries."""
from __future__ import annotations

import json
import sqlite3
import sys
from collections import defaultdict
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT_DIR))

from engine.config import load_app_config
from engine.shrinkage import shrink_rate


def compute_small_sample_insight(
    conn: sqlite3.Connection,
    early_max_balls: int = 12,
    min_future_balls: int = 18,
    prior_strength: float = 24.0,
) -> dict[str, Any]:
    """Measure how extreme small-sample matchups (<12 balls) regress vs empirical-Bayes shrinkage.

    For every batter-bowler pair that eventually reaches >= (early_max_balls + min_future_balls) balls,
    compare the first `early_max_balls` raw SR against the subsequent `min_future_balls+` SR.
    """
    rows = conn.execute(
        """
        SELECT batter, bowler, runs_off_bat
        FROM deliveries
        WHERE innings <= 2 AND wides = 0
        ORDER BY date ASC, match_id ASC, innings ASC, over ASC, ball_in_over ASC
        """
    ).fetchall()

    batter_totals: dict[str, list[int]] = defaultdict(lambda: [0, 0])  # [runs, balls]
    pair_balls: dict[tuple[str, str], list[int]] = defaultdict(list)

    for bat, bowl, runs in rows:
        batter_totals[bat][0] += int(runs)
        batter_totals[bat][1] += 1
        pair_balls[(bat, bowl)].append(int(runs))

    extreme_pairs = 0
    regressed_pairs = 0
    raw_errors: list[float] = []
    shrunk_errors: list[float] = []

    for (bat, bowl), seq in pair_balls.items():
        if len(seq) < early_max_balls + min_future_balls:
            continue
        early = seq[:early_max_balls]
        future = seq[early_max_balls:]

        early_sr = (sum(early) / len(early)) * 100.0
        future_sr = (sum(future) / len(future)) * 100.0

        b_runs, b_balls = batter_totals[bat]
        prior_rpb = shrink_rate(b_runs, b_balls, 1.32, 30.0)
        shrunk_sr = shrink_rate(sum(early), len(early), prior_rpb, prior_strength) * 100.0

        raw_errors.append(abs(early_sr - future_sr))
        shrunk_errors.append(abs(shrunk_sr - future_sr))

        # Extreme early sample: SR >= 180 or SR <= 80
        if early_sr >= 180.0 or early_sr <= 80.0:
            extreme_pairs += 1
            if abs(future_sr - prior_rpb * 100.0) < abs(early_sr - prior_rpb * 100.0):
                regressed_pairs += 1

    raw_mae = round(sum(raw_errors) / len(raw_errors), 1) if raw_errors else 0.0
    shrunk_mae = round(sum(shrunk_errors) / len(shrunk_errors), 1) if shrunk_errors else 0.0
    reg_pct = round((regressed_pairs / extreme_pairs) * 100.0, 1) if extreme_pairs else 0.0
    mae_drop_pct = round(((raw_mae - shrunk_mae) / raw_mae) * 100.0, 1) if raw_mae else 0.0

    return {
        "pairs_analyzed": len(raw_errors),
        "extreme_early_pairs": extreme_pairs,
        "regressed_pct": reg_pct,
        "raw_sr_mae": raw_mae,
        "shrunk_sr_mae": shrunk_mae,
        "mae_reduction_pct": mae_drop_pct,
    }


def main() -> None:
    cfg = load_app_config()
    db_path = ROOT_DIR / cfg["paths"]["sqlite_db"]
    conn = sqlite3.connect(str(db_path))
    res = compute_small_sample_insight(conn)
    conn.close()
    out_path = ROOT_DIR / "data" / "processed" / "small_sample_insight.json"
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(res, f, indent=2)
    print(json.dumps(res, indent=2))


if __name__ == "__main__":
    main()
