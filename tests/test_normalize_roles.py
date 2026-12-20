"""Tests for canonical venue/team normalization, bye dot balls, and recent-era role inference."""
from __future__ import annotations

import sqlite3
from pathlib import Path

from engine.aggregates import infer_player_roles
from engine.config import load_app_config
from engine.normalize import canonical_team, canonical_venue
from engine.points import compute_match_points


def test_canonical_venue_and_team():
    assert canonical_venue("M Chinnaswamy Stadium, Bangalore") == canonical_venue("M Chinnaswamy Stadium, Bengaluru")
    assert canonical_venue("Feroz Shah Kotla, Delhi") == canonical_venue("Arun Jaitley Stadium")
    assert canonical_team("Royal Challengers Bangalore") == "Royal Challengers Bengaluru"
    assert canonical_team("Delhi Daredevils") == "Delhi Capitals"


def test_bye_legbye_counts_as_bowler_dot_ball():
    deliveries = [{
        "innings": 1,
        "over": 1,
        "batter": "A",
        "non_striker": "B",
        "bowler": "C",
        "runs_off_bat": 0,
        "wides": 0,
        "noballs": 0,
        "total_runs": 1,  # e.g. 1 legbye
        "is_wicket": 0,
        "wicket_type": "",
        "player_dismissed": "",
        "fielder": "",
    }]
    res = compute_match_points(1, deliveries, ["A", "B", "C"])
    assert res["C"].detail.get("dot_balls") == 1.0


def test_recent_era_role_inference():
    cfg = load_app_config()
    db_path = Path(__file__).resolve().parent.parent / cfg["paths"]["sqlite_db"]
    if not db_path.exists():
        return
    conn = sqlite3.connect(str(db_path))
    roles = infer_player_roles(conn)
    conn.close()
    assert roles["V Kohli"] == "BAT"
    assert roles["B Sai Sudharsan"] == "BAT"
    assert roles["K Rabada"] == "BWL"
    assert roles["B Kumar"] == "BWL"
    assert roles["JC Buttler"] == "WK"
