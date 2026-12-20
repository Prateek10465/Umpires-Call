"""Precompute per-player per-match fantasy points and role heuristics in SQLite."""
from __future__ import annotations

import sqlite3
from collections import defaultdict
from typing import Any

from engine.config import load_app_config, load_scoring_config
from engine.points import compute_match_points


def ensure_player_match_points(conn: sqlite3.Connection, force_rebuild: bool = False) -> int:
    """Populate `player_match_points` table in SQLite if missing or forced."""
    cur = conn.cursor()
    if not force_rebuild:
        exists = cur.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name='player_match_points'"
        ).fetchone()
        if exists:
            cnt = cur.execute("SELECT COUNT(*) FROM player_match_points").fetchone()[0]
            if cnt > 0:
                return cnt

    cur.execute("DROP TABLE IF EXISTS player_match_points")
    cur.execute("""
        CREATE TABLE player_match_points (
            match_id INTEGER NOT NULL,
            date TEXT NOT NULL,
            season_year INTEGER NOT NULL,
            venue TEXT NOT NULL,
            team TEXT,
            player TEXT NOT NULL,
            batting REAL NOT NULL,
            bowling REAL NOT NULL,
            fielding REAL NOT NULL,
            bonus REAL NOT NULL,
            total REAL NOT NULL,
            PRIMARY KEY (match_id, player)
        )
    """)

    scoring = load_scoring_config()
    conn.row_factory = sqlite3.Row

    matches = {
        r["match_id"]: dict(r)
        for r in conn.execute("SELECT match_id, date, season_year, venue FROM matches")
    }

    mp_by_match: dict[int, list[str]] = defaultdict(list)
    player_team: dict[tuple[int, str], str] = {}
    for r in conn.execute("SELECT match_id, team, player FROM match_players"):
        mid = r["match_id"]
        mp_by_match[mid].append(r["player"])
        player_team[(mid, r["player"])] = r["team"]

    del_by_match: dict[int, list[dict[str, Any]]] = defaultdict(list)
    for r in conn.execute(
        "SELECT match_id, innings, over, batter, non_striker, bowler, "
        "runs_off_bat, wides, noballs, total_runs, is_wicket, wicket_type, "
        "player_dismissed, fielder FROM deliveries WHERE innings <= 2"
    ):
        del_by_match[r["match_id"]].append(dict(r))

    rows_to_insert = []
    for mid, m in matches.items():
        breakdowns = compute_match_points(
            mid,
            del_by_match.get(mid, []),
            mp_by_match.get(mid, []),
            scoring,
        )
        for p, bd in breakdowns.items():
            rows_to_insert.append((
                mid,
                m["date"],
                m["season_year"],
                m["venue"],
                player_team.get((mid, p)),
                p,
                bd.batting,
                bd.bowling,
                bd.fielding,
                bd.bonus,
                bd.total,
            ))

    cur.executemany(
        "INSERT INTO player_match_points VALUES (?,?,?,?,?,?,?,?,?,?,?)",
        rows_to_insert,
    )
    cur.execute("CREATE INDEX idx_pmp_player_date ON player_match_points(player, date)")
    cur.execute("CREATE INDEX idx_pmp_date ON player_match_points(date)")
    cur.execute("CREATE INDEX idx_pmp_season ON player_match_points(season_year)")
    conn.commit()
    return len(rows_to_insert)


def infer_player_roles(conn: sqlite3.Connection) -> dict[str, str]:
    """Heuristically infer WK / BAT / AR / BWL from career ball-by-ball participation."""
    bat_balls: dict[str, int] = defaultdict(int)
    bowl_balls: dict[str, int] = defaultdict(int)
    stumpings: dict[str, int] = defaultdict(int)

    for r in conn.execute(
        "SELECT batter, COUNT(*) as c FROM deliveries WHERE innings <= 2 AND wides = 0 GROUP BY batter"
    ):
        bat_balls[r[0]] = r[1]

    for r in conn.execute(
        "SELECT bowler, COUNT(*) as c FROM deliveries WHERE innings <= 2 AND wides = 0 AND noballs = 0 GROUP BY bowler"
    ):
        bowl_balls[r[0]] = r[1]

    for r in conn.execute(
        "SELECT fielder, COUNT(*) as c FROM deliveries WHERE is_wicket = 1 AND wicket_type = 'stumped' AND fielder IS NOT NULL GROUP BY fielder"
    ):
        stumpings[r[0]] = r[1]

    all_p = set(bat_balls) | set(bowl_balls) | set(stumpings)
    roles: dict[str, str] = {}
    for p in all_p:
        if stumpings[p] >= 2:
            roles[p] = "WK"
        else:
            bf = bat_balls[p]
            bb = bowl_balls[p]
            if bf >= 120 and bb >= 120:
                roles[p] = "AR"
            elif bb > bf * 1.2:
                roles[p] = "BWL"
            elif bf > 0 and bb >= 60 and bf >= 60:
                roles[p] = "AR"
            elif bb > bf:
                roles[p] = "BWL"
            else:
                roles[p] = "BAT"
    return roles
