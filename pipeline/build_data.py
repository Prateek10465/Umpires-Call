"""Build processed SQLite database from raw IPL ball-by-ball CSVs."""
from __future__ import annotations

import csv
import sqlite3
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT_DIR))

from engine.config import load_app_config


def _int_or_none(val: str) -> int | None:
    val = val.strip()
    return int(val) if val else None


def _int_or_zero(val: str) -> int:
    val = val.strip()
    return int(val) if val else 0


def build_sqlite(raw_dir: Path, db_path: Path) -> dict[str, int]:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    if db_path.exists():
        db_path.unlink()

    conn = sqlite3.connect(str(db_path))
    cur = conn.cursor()
    cur.execute("PRAGMA journal_mode = WAL;")
    cur.execute("PRAGMA synchronous = OFF;")

    cur.execute("""
        CREATE TABLE matches (
            match_id INTEGER PRIMARY KEY,
            season TEXT NOT NULL,
            season_year INTEGER NOT NULL,
            date TEXT NOT NULL,
            match_number INTEGER,
            venue TEXT NOT NULL,
            city TEXT,
            team1 TEXT NOT NULL,
            team2 TEXT NOT NULL,
            toss_winner TEXT,
            toss_decision TEXT,
            winner TEXT,
            result TEXT,
            winner_runs INTEGER,
            winner_wickets INTEGER,
            method TEXT,
            player_of_match TEXT
        )
    """)

    cur.execute("""
        CREATE TABLE match_players (
            match_id INTEGER NOT NULL,
            team TEXT NOT NULL,
            player TEXT NOT NULL,
            PRIMARY KEY (match_id, team, player)
        )
    """)

    cur.execute("""
        CREATE TABLE deliveries (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            match_id INTEGER NOT NULL,
            season_year INTEGER NOT NULL,
            date TEXT NOT NULL,
            venue TEXT NOT NULL,
            innings INTEGER NOT NULL,
            over INTEGER NOT NULL,
            ball_in_over INTEGER NOT NULL,
            batting_team TEXT NOT NULL,
            bowling_team TEXT NOT NULL,
            batter TEXT NOT NULL,
            non_striker TEXT NOT NULL,
            bowler TEXT NOT NULL,
            runs_off_bat INTEGER NOT NULL,
            extras INTEGER NOT NULL,
            total_runs INTEGER NOT NULL,
            wides INTEGER NOT NULL,
            noballs INTEGER NOT NULL,
            byes INTEGER NOT NULL,
            legbyes INTEGER NOT NULL,
            penalty INTEGER NOT NULL,
            is_wicket INTEGER NOT NULL,
            wicket_type TEXT,
            player_dismissed TEXT,
            fielder TEXT
        )
    """)

    # Load matches
    match_count = 0
    with open(raw_dir / "matches.csv", encoding="utf-8") as f:
        rows = []
        for r in csv.DictReader(f):
            rows.append((
                int(r["match_id"]),
                r["season"],
                int(r["date"][:4]),
                r["date"],
                _int_or_none(r["match_number"]),
                r["venue"],
                r["city"] or None,
                r["team1"],
                r["team2"],
                r["toss_winner"] or None,
                r["toss_decision"] or None,
                r["winner"] or None,
                r["result"] or None,
                _int_or_none(r["winner_runs"]),
                _int_or_none(r["winner_wickets"]),
                r["method"] or None,
                r["player_of_match"] or None,
            ))
        cur.executemany(
            "INSERT INTO matches VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            rows,
        )
        match_count = len(rows)

    # Load match_players
    mp_count = 0
    with open(raw_dir / "match_players.csv", encoding="utf-8") as f:
        rows = [
            (int(r["match_id"]), r["team"], r["player"])
            for r in csv.DictReader(f)
        ]
        cur.executemany("INSERT INTO match_players VALUES (?,?,?)", rows)
        mp_count = len(rows)

    # Load deliveries (batch insert)
    del_count = 0
    batch = []
    with open(raw_dir / "deliveries.csv", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            batch.append((
                int(r["match_id"]),
                int(r["date"][:4]),
                r["date"],
                r["venue"],
                int(r["innings"]),
                int(r["over"]),
                int(r["ball_in_over"]),
                r["batting_team"],
                r["bowling_team"],
                r["batter"],
                r["non_striker"],
                r["bowler"],
                _int_or_zero(r["runs_off_bat"]),
                _int_or_zero(r["extras"]),
                _int_or_zero(r["total_runs"]),
                _int_or_zero(r["wides"]),
                _int_or_zero(r["noballs"]),
                _int_or_zero(r["byes"]),
                _int_or_zero(r["legbyes"]),
                _int_or_zero(r["penalty"]),
                _int_or_zero(r["is_wicket"]),
                r["wicket_type"] or None,
                r["player_dismissed"] or None,
                r["fielder"] or None,
            ))
            if len(batch) >= 25000:
                cur.executemany(
                    """INSERT INTO deliveries (
                        match_id, season_year, date, venue, innings, over, ball_in_over,
                        batting_team, bowling_team, batter, non_striker, bowler,
                        runs_off_bat, extras, total_runs, wides, noballs, byes, legbyes, penalty,
                        is_wicket, wicket_type, player_dismissed, fielder
                    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                    batch,
                )
                del_count += len(batch)
                batch.clear()
        if batch:
            cur.executemany(
                """INSERT INTO deliveries (
                    match_id, season_year, date, venue, innings, over, ball_in_over,
                    batting_team, bowling_team, batter, non_striker, bowler,
                    runs_off_bat, extras, total_runs, wides, noballs, byes, legbyes, penalty,
                    is_wicket, wicket_type, player_dismissed, fielder
                ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                batch,
            )
            del_count += len(batch)

    # Create indexes for fast analytical queries
    cur.execute("CREATE INDEX idx_matches_date ON matches(date);")
    cur.execute("CREATE INDEX idx_matches_season ON matches(season_year);")
    cur.execute("CREATE INDEX idx_mp_player ON match_players(player);")
    cur.execute("CREATE INDEX idx_del_match ON deliveries(match_id);")
    cur.execute("CREATE INDEX idx_del_batter ON deliveries(batter);")
    cur.execute("CREATE INDEX idx_del_bowler ON deliveries(bowler);")
    cur.execute("CREATE INDEX idx_del_pair ON deliveries(batter, bowler);")

    conn.commit()
    conn.close()
    return {"matches": match_count, "match_players": mp_count, "deliveries": del_count}


def main() -> None:
    cfg = load_app_config()
    raw_dir = ROOT_DIR / cfg["paths"]["raw_dir"]
    db_path = ROOT_DIR / cfg["paths"]["sqlite_db"]
    stats = build_sqlite(raw_dir, db_path)
    print(f"Built {db_path}: {stats}")


if __name__ == "__main__":
    main()
