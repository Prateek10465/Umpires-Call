"""Tests for the leakage-free backtest."""
from __future__ import annotations

import sqlite3
from pathlib import Path

from engine.backtest import run_backtest
from engine.config import load_app_config


def test_backtest_runs_and_beats_random():
    cfg = load_app_config()
    db_path = Path(__file__).resolve().parent.parent / cfg["paths"]["sqlite_db"]
    if not db_path.exists():
        return
    conn = sqlite3.connect(str(db_path))
    res = run_backtest(conn, seasons=[2024, 2025, 2026], cfg=cfg)
    conn.close()

    assert res["matches_evaluated"] > 150
    model_pts = res["strategies"]["umpire_model"]["meanCaptainPoints"]
    rand_pts = res["strategies"]["random"]["meanCaptainPoints"]
    assert model_pts > rand_pts
