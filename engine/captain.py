"""Leakage-aware Captain & Vice-Captain ranker with explainable drivers."""
from __future__ import annotations

import math
import sqlite3
from dataclasses import dataclass
from typing import Any

from engine.config import load_app_config
from engine.matchups import get_matchup
from engine.normalize import canonical_venue
from engine.shrinkage import expected_points_interval, shrink_rate

LEAGUE_AVG_MATCH_POINTS = 51.0


@dataclass
class CaptainPick:
    player_id: str
    team: str
    expected_points: float
    low: float
    high: float
    rank: int
    confidence: str
    matches_played: int
    drivers: list[dict[str, Any]]

    def to_dict(self) -> dict[str, Any]:
        return {
            "playerId": self.player_id,
            "team": self.team,
            "expectedPoints": round(self.expected_points, 1),
            "low": self.low,
            "high": self.high,
            "rank": self.rank,
            "confidence": self.confidence,
            "matchesPlayed": self.matches_played,
            "drivers": self.drivers,
        }


def rank_captains(
    conn: sqlite3.Connection,
    players: list[tuple[str, str]],  # list of (player_name, team_name)
    venue: str,
    before_date: str | None = None,
    opposing_bowlers_by_team: dict[str, list[str]] | None = None,
    cfg: dict[str, Any] | None = None,
) -> list[CaptainPick]:
    """Rank players for Captain (2x) and Vice-Captain (1.5x) using only pre-match data."""
    app_cfg = cfg or load_app_config()
    cm_cfg = app_cfg["captain_model"]
    window = int(cm_cfg["recent_matches_window"])
    decay = float(cm_cfg["recent_decay"])
    weights = cm_cfg["weights"]
    prior_venue = float(app_cfg["shrinkage"]["prior_matches_venue"])

    c_venue = canonical_venue(venue)
    picks: list[CaptainPick] = []

    for player, team in players:
        date_clause = "AND date < ?" if before_date else ""
        params: list[Any] = [player] + ([before_date] if before_date else [])

        rows = conn.execute(
            f"""
            SELECT total, venue
            FROM player_match_points
            WHERE player = ? AND legal_balls >= 180 {date_clause}
            ORDER BY date DESC, match_id DESC
            """,
            params,
        ).fetchall()

        n_matches = len(rows)
        totals = [float(r[0]) for r in rows]

        if n_matches == 0:
            career_shrunk = LEAGUE_AVG_MATCH_POINTS
            recent_form = LEAGUE_AVG_MATCH_POINTS
            venue_adj = 0.0
            std_pts = 26.0
        else:
            career_mean = sum(totals) / n_matches
            career_shrunk = shrink_rate(sum(totals), n_matches, LEAGUE_AVG_MATCH_POINTS, 5.0)

            # Exponentially weighted recent form
            recent_slice = totals[:window]
            w_sum = 0.0
            v_sum = 0.0
            for idx, val in enumerate(recent_slice):
                w = decay ** idx
                w_sum += w
                v_sum += w * val
            recent_form = v_sum / w_sum if w_sum > 0 else career_shrunk

            # Venue adjustment (shrunk toward career_shrunk using canonical venue name)
            venue_totals = [float(r[0]) for r in rows if r[1] == c_venue]
            if venue_totals:
                venue_shrunk = shrink_rate(
                    sum(venue_totals), len(venue_totals), career_shrunk, prior_venue
                )
                venue_adj = venue_shrunk - career_shrunk
            else:
                venue_adj = 0.0

            # Sample std dev
            if n_matches > 1:
                var = sum((x - career_mean) ** 2 for x in totals) / (n_matches - 1)
                std_pts = math.sqrt(var)
            else:
                std_pts = 26.0

        # Matchup adjustment against opposing bowlers (if provided)
        matchup_adj = 0.0
        if opposing_bowlers_by_team:
            opp_bowlers = []
            for t, b_list in opposing_bowlers_by_team.items():
                if t != team:
                    opp_bowlers.extend(b_list)
            if opp_bowlers and n_matches > 0:
                sr_diffs = []
                for b in opp_bowlers[:5]:
                    mu = get_matchup(conn, player, b, before_date=before_date, cfg=app_cfg)
                    if mu.balls >= 6:
                        sr_diffs.append((mu.shrunk_strike_rate - 132.0) * 0.12 - (mu.shrunk_dismissal_rate - 0.045) * 45.0)
                if sr_diffs:
                    raw_mu = sum(sr_diffs) / len(sr_diffs)
                    matchup_adj = max(-6.0, min(6.0, raw_mu))

        expected = (
            weights["recent_form"] * recent_form
            + weights["career_baseline"] * career_shrunk
            + weights["venue_adjustment"] * (career_shrunk + venue_adj)
            + matchup_adj
        )
        low, high = expected_points_interval(expected, std_pts, n_matches)

        if n_matches >= cm_cfg["min_matches_for_high_conf"]:
            conf = "high"
        elif n_matches >= 5:
            conf = "medium"
        else:
            conf = "low"

        drivers = [
            {"label": f"Recent form (last {min(n_matches, window)})", "value": round(recent_form, 1)},
            {"label": "Shrunk career baseline", "value": round(career_shrunk, 1)},
            {"label": "Venue adjustment", "value": round(venue_adj, 1)},
            {"label": "Matchup edge", "value": round(matchup_adj, 1)},
        ]

        picks.append(
            CaptainPick(
                player_id=player,
                team=team,
                expected_points=expected,
                low=low,
                high=high,
                rank=0,
                confidence=conf,
                matches_played=n_matches,
                drivers=drivers,
            )
        )

    picks.sort(key=lambda x: x.expected_points, reverse=True)
    for i, p in enumerate(picks, start=1):
        p.rank = i
    return picks
