"""Tests for shrinkage, matchups, and leakage-free captain ranking."""
from __future__ import annotations

import sqlite3
from pathlib import Path

from engine.aggregates import ensure_player_match_points
from engine.captain import rank_captains
from engine.config import load_app_config
from engine.matchups import get_matchup
from engine.shrinkage import confidence_label, expected_points_interval, shrink_rate


def test_shrinkage_pulls_tiny_samples_toward_prior():
    # 1 ball for 6 runs = 600 SR raw; shrunk with prior_strength=24 toward 1.30 rpb
    shrunk = shrink_rate(6, 1, 1.30, 24.0)
    assert 1.30 < shrunk < 1.60
    assert confidence_label(1) == "low"
    assert confidence_label(15) == "medium"
    assert confidence_label(40) == "high"


def test_interval_widens_for_fewer_matches():
    low_few, high_few = expected_points_interval(50.0, 25.0, 2)
    low_many, high_many = expected_points_interval(50.0, 25.0, 50)
    assert (high_few - low_few) > (high_many - low_many)


def test_real_matchup_and_captain_ranker():
    cfg = load_app_config()
    db_path = Path(__file__).resolve().parent.parent / cfg["paths"]["sqlite_db"]
    if not db_path.exists():
        return
    conn = sqlite3.connect(str(db_path))
    n_rows = ensure_player_match_points(conn)
    assert n_rows > 25000

    mu = get_matchup(conn, "V Kohli", "JJ Bumrah")
    assert mu.balls > 36
    assert mu.confidence == "high"
    assert 50.0 < mu.shrunk_strike_rate < 250.0

    # Rank captains for a real 2026 match using only pre-match data
    m = conn.execute(
        "SELECT match_id, date, venue FROM matches ORDER BY date DESC LIMIT 1"
    ).fetchone()
    mid, mdate, venue = m[0], m[1], m[2]
    squad = [
        (r[0], r[1])
        for r in conn.execute("SELECT player, team FROM match_players WHERE match_id = ?", (mid,))
    ]
    picks = rank_captains(conn, squad, venue=venue, before_date=mdate)
    conn.close()

    assert len(picks) == len(squad)
    assert picks[0].rank == 1
    assert picks[0].expected_points >= picks[1].expected_points
    assert picks[0].low <= picks[0].expected_points <= picks[0].high
