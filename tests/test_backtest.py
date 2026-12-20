"""Tests for the leakage-free backtest."""
from __future__ import annotations

import sqlite3
from pathlib import Path

from engine.backtest import _bootstrap_mean_ci, run_backtest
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
    assert res["strategies"]["umpire_model"]["meanCaptainPointsCI95"]["low"] < model_pts
    assert res["strategies"]["umpire_model"]["meanCaptainPointsCI95"]["high"] > model_pts
    assert set(res["per_season_mean"]) == {"2024", "2025", "2026"}
    assert "season_avg" in res["paired_lifts"]
    assert "no_recent_form" in res["strategies"]
    assert res["interval_calibration"]["matches"] == res["matches_evaluated"]
    assert 0 <= res["interval_calibration"]["coveragePct"] <= 100


def test_bootstrap_mean_interval_is_reproducible_and_contains_center():
    values = [10.0, 12.0, 14.0, 16.0]
    interval = _bootstrap_mean_ci(values, seed=7)

    assert interval == _bootstrap_mean_ci(values, seed=7)
    assert interval["low"] < sum(values) / len(values) < interval["high"]
