"""Precompute per-player per-match fantasy points and role heuristics in SQLite."""
from __future__ import annotations

import sqlite3
from collections import defaultdict
from typing import Any

from engine.config import load_app_config, load_scoring_config
from engine.normalize import canonical_team, canonical_venue
from engine.points import compute_match_points


def ensure_player_match_points(conn: sqlite3.Connection, force_rebuild: bool = False) -> int:
    """Populate `player_match_points` table in SQLite if missing or forced."""
    cur = conn.cursor()
    if not force_rebuild:
        exists = cur.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name='player_match_points'"
        ).fetchone()
        if exists:
            cols = {r[1] for r in cur.execute("PRAGMA table_info(player_match_points)").fetchall()}
            if "legal_balls" in cols:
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
            legal_balls INTEGER NOT NULL,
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
        player_team[(mid, r["player"])] = canonical_team(r["team"])

    del_by_match: dict[int, list[dict[str, Any]]] = defaultdict(list)
    legal_by_match: dict[int, int] = defaultdict(int)
    for r in conn.execute(
        "SELECT match_id, innings, over, batter, non_striker, bowler, "
        "runs_off_bat, wides, noballs, total_runs, is_wicket, wicket_type, "
        "player_dismissed, fielder FROM deliveries WHERE innings <= 2"
    ):
        d = dict(r)
        mid = d["match_id"]
        del_by_match[mid].append(d)
        if int(d["wides"]) == 0 and int(d["noballs"]) == 0:
            legal_by_match[mid] += 1

    rows_to_insert = []
    for mid, m in matches.items():
        c_venue = canonical_venue(m["venue"])
        l_balls = legal_by_match.get(mid, 0)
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
                c_venue,
                player_team.get((mid, p)),
                p,
                bd.batting,
                bd.bowling,
                bd.fielding,
                bd.bonus,
                bd.total,
                l_balls,
            ))

    cur.executemany(
        "INSERT INTO player_match_points VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
        rows_to_insert,
    )
    cur.execute("CREATE INDEX idx_pmp_player_date ON player_match_points(player, date)")
    cur.execute("CREATE INDEX idx_pmp_date ON player_match_points(date)")
    cur.execute("CREATE INDEX idx_pmp_season ON player_match_points(season_year)")
    conn.commit()
    return len(rows_to_insert)


def infer_player_roles(conn: sqlite3.Connection, recent_min_year: int = 2023) -> dict[str, str]:
    """Infer WK / BAT / AR / BWL from recent-era fantasy points share (2023+).

    Avoids mislabeling career batters like V Kohli (who bowled occasionally in 2008-2016)
    or frontline bowlers like K Rabada / B Kumar / Mohammed Siraj as all-rounders.
    """
    ensure_player_match_points(conn)

    # Stumpings in recent era (2022+) or career
    stump_recent: dict[str, int] = defaultdict(int)
    stump_career: dict[str, int] = defaultdict(int)
    for r in conn.execute(
        "SELECT fielder, season_year, COUNT(*) FROM deliveries "
        "WHERE is_wicket = 1 AND wicket_type = 'stumped' AND fielder IS NOT NULL "
        "GROUP BY fielder, season_year"
    ):
        stump_career[r[0]] += r[2]
        if int(r[1]) >= 2022:
            stump_recent[r[0]] += r[2]

    recent_pts: dict[str, list[float]] = defaultdict(lambda: [0.0, 0.0, 0.0])  # [bat, bowl, matches]
    career_pts: dict[str, list[float]] = defaultdict(lambda: [0.0, 0.0, 0.0])
    for player, sy, bat, bowl in conn.execute(
        "SELECT player, season_year, batting, bowling FROM player_match_points"
    ):
        career_pts[player][0] += max(0.0, float(bat))
        career_pts[player][1] += max(0.0, float(bowl))
        career_pts[player][2] += 1
        if int(sy) >= recent_min_year:
            recent_pts[player][0] += max(0.0, float(bat))
            recent_pts[player][1] += max(0.0, float(bowl))
            recent_pts[player][2] += 1

    roles: dict[str, str] = {}
    for p in career_pts:
        if stump_recent[p] >= 2 or (recent_pts[p][2] == 0 and stump_career[p] >= 3):
            roles[p] = "WK"
            continue

        bat, bowl, m = recent_pts[p] if recent_pts[p][2] >= 3 else career_pts[p]
        total = bat + bowl
        if total <= 0:
            roles[p] = "BAT"
            continue
        bowl_share = bowl / total
        if bowl_share >= 0.78:
            roles[p] = "BWL"
        elif bowl_share <= 0.18:
            roles[p] = "BAT"
        else:
            roles[p] = "AR"
    return roles


def compute_venue_profiles(conn: sqlite3.Connection, min_year: int = 2022) -> dict[str, dict[str, Any]]:
    """Compute canonical venue scoring profile (matches, avg match points, batting share, bias)."""
    ensure_player_match_points(conn)
    rows = conn.execute(
        """
        SELECT venue, batting, bowling, total, match_id
        FROM player_match_points
        WHERE season_year >= ? AND legal_balls >= 180
        """,
        (min_year,),
    ).fetchall()

    acc: dict[str, list[Any]] = defaultdict(lambda: [0.0, 0.0, 0.0, set()])
    for v, bat, bowl, tot, mid in rows:
        acc[v][0] += max(0.0, float(bat))
        acc[v][1] += max(0.0, float(bowl))
        acc[v][2] += float(tot)
        acc[v][3].add(mid)

    profiles: dict[str, dict[str, Any]] = {}
    for v, (bat, bowl, tot, mids) in acc.items():
        n = len(mids)
        if n == 0:
            continue
        bat_share = round((bat / max(1.0, bat + bowl)) * 100.0, 1)
        if bat_share >= 60.0:
            bias = "Bat-Friendly"
        elif bat_share <= 55.0:
            bias = "Bowl-Friendly"
        else:
            bias = "Balanced"
        profiles[v] = {
            "matches": n,
            "avgMatchPts": round(tot / n, 0),
            "batSharePct": bat_share,
            "bias": bias,
        }
    return profiles
