"""Unit tests for the Dream11 T20 fantasy points engine."""
from __future__ import annotations

import sqlite3
from pathlib import Path

from engine.config import load_app_config, load_scoring_config
from engine.points import compute_match_points, points_for_match


def _ball(
    batter: str = "A Batter",
    bowler: str = "B Bowler",
    runs_off_bat: int = 0,
    wides: int = 0,
    noballs: int = 0,
    total_runs: int | None = None,
    innings: int = 1,
    over: int = 1,
    is_wicket: int = 0,
    wicket_type: str = "",
    player_dismissed: str = "",
    fielder: str = "",
) -> dict:
    tr = total_runs if total_runs is not None else (runs_off_bat + wides + noballs)
    return {
        "innings": innings,
        "over": over,
        "batter": batter,
        "non_striker": "C Partner",
        "bowler": bowler,
        "runs_off_bat": runs_off_bat,
        "wides": wides,
        "noballs": noballs,
        "total_runs": tr,
        "is_wicket": is_wicket,
        "wicket_type": wicket_type,
        "player_dismissed": player_dismissed,
        "fielder": fielder,
    }


def test_batting_fifty_and_sr_bonus():
    # 50 off 25 balls: 10 fours (40) + 10 singles (10) -> SR=200
    deliveries = [_ball(runs_off_bat=4, over=1) for _ in range(10)]
    deliveries += [_ball(runs_off_bat=1, over=2) for _ in range(10)]
    deliveries += [_ball(runs_off_bat=0, over=3) for _ in range(5)]

    res = compute_match_points(1, deliveries, ["A Batter", "B Bowler"])
    bat = res["A Batter"]
    # 50 runs + 10*4 fours (40) + 50-run bonus (8) + SR>170 (6) + XI (4) = 108
    assert bat.batting == 50 + 40 + 8 + 6
    assert bat.bonus == 4
    assert bat.total == 108


def test_bowling_maiden_lbw_and_three_wicket_haul():
    # 2 overs: over 1 is a maiden with 1 bowled wicket; over 2 has 2 lbw wickets and 2 runs
    deliveries = [
        _ball(bowler="B Bowler", over=1, is_wicket=1, wicket_type="bowled", player_dismissed="X1"),
    ] + [_ball(bowler="B Bowler", over=1) for _ in range(5)] + [
        _ball(bowler="B Bowler", over=2, is_wicket=1, wicket_type="lbw", player_dismissed="X2"),
        _ball(bowler="B Bowler", over=2, is_wicket=1, wicket_type="lbw", player_dismissed="X3"),
        _ball(bowler="B Bowler", over=2, runs_off_bat=2),
    ] + [_ball(bowler="B Bowler", over=2) for _ in range(3)]

    res = compute_match_points(2, deliveries, ["B Bowler"])
    bowl = res["B Bowler"]
    # Dots: 11 (+11), Wickets: 3*30 (+90), LBW/Bowled: 3*8 (+24), 3W haul (+4), Maiden (+12), Econ=1.0 (<5 -> +6)
    assert bowl.bowling == 11 + 90 + 24 + 4 + 12 + 6
    assert bowl.detail["maidens"] == 12
    assert bowl.detail["economy_bonus"] == 6


def test_super_overs_excluded_and_caught_and_bowled():
    deliveries = [
        _ball(batter="V Kohli", bowler="JJ Bumrah", over=1, is_wicket=1, wicket_type="caught and bowled", player_dismissed="V Kohli"),
        # Super over (innings 3) must be ignored
        _ball(batter="V Kohli", bowler="JJ Bumrah", innings=3, over=1, runs_off_bat=6),
    ]
    res = compute_match_points(3, deliveries, ["V Kohli", "JJ Bumrah"])
    assert res["V Kohli"].batting == -2  # duck in regular innings, super over 6 ignored
    assert res["JJ Bumrah"].fielding == 8  # caught and bowled catch credit


def test_real_first_ipl_match_mccullum():
    """Verify BB McCullum's famous 158* in IPL match #1 (335982) on real SQLite data."""
    cfg = load_app_config()
    db_path = Path(__file__).resolve().parent.parent / cfg["paths"]["sqlite_db"]
    if not db_path.exists():
        return
    conn = sqlite3.connect(str(db_path))
    res = points_for_match(conn, 335982, load_scoring_config())
    conn.close()
    mcc = res["BB McCullum"]
    # 158* off 73 balls (10 fours, 13 sixes):
    # 158 runs + 40 (fours) + 78 (sixes) + 16 (century) + 6 (SR>170) + 4 (XI) = 302
    assert mcc.detail["runs"] == 158
    assert mcc.detail["fours_bonus"] == 40
    assert mcc.detail["sixes_bonus"] == 78
    assert mcc.detail["milestone_bonus"] == 16
    assert mcc.detail["strike_rate_bonus"] == 6
    assert mcc.batting == 298
    assert mcc.fielding == 8
    assert mcc.total == 310
