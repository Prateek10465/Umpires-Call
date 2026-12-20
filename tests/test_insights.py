"""Tests for small-sample matchup regression insight."""
from __future__ import annotations

import sqlite3
from pathlib import Path

from engine.config import load_app_config
from engine.insights import compute_small_sample_insight


def test_small_sample_insight_on_real_data():
    cfg = load_app_config()
    db_path = Path(__file__).resolve().parent.parent / cfg["paths"]["sqlite_db"]
    if not db_path.exists():
        return
    conn = sqlite3.connect(str(db_path))
    res = compute_small_sample_insight(conn)
    conn.close()

    assert res["pairs_analyzed"] > 1000
    assert res["regressed_pct"] > 80.0
    assert res["shrunk_sr_mae"] < res["raw_sr_mae"]
