"""Batter vs bowler (and phase/venue) matchup intelligence with shrinkage."""
from __future__ import annotations

import sqlite3
from dataclasses import dataclass
from typing import Any

from engine.config import load_app_config
from engine.shrinkage import confidence_label, shrink_rate

LEAGUE_AVG_SR = 132.0
LEAGUE_AVG_DISMISSAL_RATE = 0.045


@dataclass
class MatchupStat:
    batter_id: str
    bowler_id: str | None
    phase: str | None
    venue: str | None
    balls: int
    runs: int
    dismissals: int
    raw_strike_rate: float
    shrunk_strike_rate: float
    shrunk_dismissal_rate: float
    confidence: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "batterId": self.batter_id,
            "bowlerId": self.bowler_id,
            "phase": self.phase,
            "venue": self.venue,
            "balls": self.balls,
            "runs": self.runs,
            "dismissals": self.dismissals,
            "rawStrikeRate": round(self.raw_strike_rate, 1),
            "shrunkStrikeRate": round(self.shrunk_strike_rate, 1),
            "shrunkDismissalRate": round(self.shrunk_dismissal_rate, 4),
            "confidence": self.confidence,
        }


def get_matchup(
    conn: sqlite3.Connection,
    batter: str,
    bowler: str,
    phase: str | None = None,
    venue: str | None = None,
    before_date: str | None = None,
    cfg: dict[str, Any] | None = None,
) -> MatchupStat:
    """Compute shrunk batter-vs-bowler matchup stats with optional phase/venue/date filters."""
    app_cfg = cfg or load_app_config()
    shrink_cfg = app_cfg["shrinkage"]
    prior_strength = float(shrink_cfg["prior_balls_batter_bowler"])
    conf_thresholds = shrink_cfg["confidence_thresholds"]

    clauses = ["innings <= 2", "wides = 0", "batter = ?", "bowler = ?"]
    params: list[Any] = [batter, bowler]

    if phase and phase in app_cfg["phases"]:
        ov_min, ov_max = app_cfg["phases"][phase]
        clauses.append("over BETWEEN ? AND ?")
        params.extend([ov_min, ov_max])
    if venue:
        clauses.append("venue = ?")
        params.append(venue)
    if before_date:
        clauses.append("date < ?")
        params.append(before_date)

    where_sql = " AND ".join(clauses)
    row = conn.execute(
        f"""
        SELECT
            COUNT(*) AS balls,
            COALESCE(SUM(runs_off_bat), 0) AS runs,
            COALESCE(SUM(CASE WHEN is_wicket = 1 AND player_dismissed = batter AND wicket_type != 'run out' THEN 1 ELSE 0 END), 0) AS dismissals
        FROM deliveries
        WHERE {where_sql}
        """,
        params,
    ).fetchone()

    balls = int(row[0] or 0)
    runs = int(row[1] or 0)
    dismissals = int(row[2] or 0)

    # Batter's own baseline (shrunk toward league average) as the prior for this matchup
    b_clauses = ["innings <= 2", "wides = 0", "batter = ?"]
    b_params: list[Any] = [batter]
    if before_date:
        b_clauses.append("date < ?")
        b_params.append(before_date)
    b_row = conn.execute(
        f"""
        SELECT
            COUNT(*) AS balls,
            COALESCE(SUM(runs_off_bat), 0) AS runs,
            COALESCE(SUM(CASE WHEN is_wicket = 1 AND player_dismissed = batter AND wicket_type != 'run out' THEN 1 ELSE 0 END), 0) AS dismissals
        FROM deliveries
        WHERE {' AND '.join(b_clauses)}
        """,
        b_params,
    ).fetchone()

    b_balls = int(b_row[0] or 0)
    b_runs = int(b_row[1] or 0)
    b_dis = int(b_row[2] or 0)

    prior_rpb = shrink_rate(b_runs, b_balls, LEAGUE_AVG_SR / 100.0, 30.0)
    prior_dis = shrink_rate(b_dis, b_balls, LEAGUE_AVG_DISMISSAL_RATE, 30.0)

    raw_sr = (runs / balls * 100.0) if balls > 0 else (prior_rpb * 100.0)
    shrunk_rpb = shrink_rate(runs, balls, prior_rpb, prior_strength)
    shrunk_dis = shrink_rate(dismissals, balls, prior_dis, prior_strength)
    conf = confidence_label(balls, conf_thresholds)

    return MatchupStat(
        batter_id=batter,
        bowler_id=bowler,
        phase=phase,
        venue=venue,
        balls=balls,
        runs=runs,
        dismissals=dismissals,
        raw_strike_rate=raw_sr,
        shrunk_strike_rate=shrunk_rpb * 100.0,
        shrunk_dismissal_rate=shrunk_dis,
        confidence=conf,
    )
