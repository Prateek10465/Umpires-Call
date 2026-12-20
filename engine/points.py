"""Pure, config-driven Dream11 T20 fantasy points engine."""
from __future__ import annotations

import sqlite3
from collections import defaultdict
from dataclasses import dataclass, field
from typing import Any

from engine.config import load_scoring_config

BOWLER_WICKET_TYPES = frozenset({
    "caught",
    "bowled",
    "lbw",
    "caught and bowled",
    "stumped",
    "hit wicket",
})
LBW_BOWLED_TYPES = frozenset({"lbw", "bowled"})


@dataclass
class PointsBreakdown:
    player_id: str
    match_id: int
    batting: float = 0.0
    bowling: float = 0.0
    fielding: float = 0.0
    bonus: float = 0.0
    total: float = 0.0
    detail: dict[str, float] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return {
            "playerId": self.player_id,
            "matchId": str(self.match_id),
            "batting": self.batting,
            "bowling": self.bowling,
            "fielding": self.fielding,
            "bonus": self.bonus,
            "total": self.total,
            "detail": self.detail,
        }


def compute_match_points(
    match_id: int,
    deliveries: list[dict[str, Any]],
    players: list[str],
    scoring: dict[str, Any] | None = None,
) -> dict[str, PointsBreakdown]:
    """Compute fantasy points for every player in a match from ball-by-ball rows."""
    cfg = scoring or load_scoring_config()
    exclude_so = cfg.get("exclude_super_overs", True)

    # Per-player accumulators
    bat_runs: dict[str, int] = defaultdict(int)
    bat_balls: dict[str, int] = defaultdict(int)
    bat_fours: dict[str, int] = defaultdict(int)
    bat_sixes: dict[str, int] = defaultdict(int)
    dismissed: set[str] = set()

    bowl_legal_balls: dict[str, int] = defaultdict(int)
    bowl_runs: dict[str, int] = defaultdict(int)
    bowl_dots: dict[str, int] = defaultdict(int)
    bowl_wickets: dict[str, int] = defaultdict(int)
    bowl_lbw_bowled: dict[str, int] = defaultdict(int)
    over_stats: dict[tuple[int, int, str], list[int]] = defaultdict(lambda: [0, 0])  # [legal_balls, runs_conceded]

    catches: dict[str, int] = defaultdict(int)
    stumpings: dict[str, int] = defaultdict(int)
    run_outs: dict[str, int] = defaultdict(int)

    all_players: set[str] = set(players)

    for d in deliveries:
        innings = int(d["innings"])
        if exclude_so and innings > 2:
            continue

        batter = d["batter"]
        bowler = d["bowler"]
        all_players.add(batter)
        all_players.add(bowler)
        if d.get("non_striker"):
            all_players.add(d["non_striker"])

        runs_bat = int(d["runs_off_bat"])
        wides = int(d["wides"])
        noballs = int(d["noballs"])
        total_runs = int(d["total_runs"])

        # Batting
        bat_runs[batter] += runs_bat
        if wides == 0:
            bat_balls[batter] += 1
        if runs_bat == 4:
            bat_fours[batter] += 1
        elif runs_bat == 6:
            bat_sixes[batter] += 1

        # Bowling
        is_legal = (wides == 0 and noballs == 0)
        conceded = runs_bat + wides + noballs
        bowl_runs[bowler] += conceded
        if is_legal:
            bowl_legal_balls[bowler] += 1
            # Under Dream11 T20 rules, byes and legbyes do not break a bowler's dot ball
            if runs_bat == 0:
                bowl_dots[bowler] += 1

        ov_key = (innings, int(d["over"]), bowler)
        if is_legal:
            over_stats[ov_key][0] += 1
        over_stats[ov_key][1] += conceded

        # Wickets & fielding
        if int(d["is_wicket"]) == 1:
            wtype = (d.get("wicket_type") or "").strip().lower()
            p_out = d.get("player_dismissed") or ""
            fielder = d.get("fielder") or ""

            if p_out and wtype != "retired hurt":
                dismissed.add(p_out)

            if wtype in BOWLER_WICKET_TYPES:
                bowl_wickets[bowler] += 1
                if wtype in LBW_BOWLED_TYPES:
                    bowl_lbw_bowled[bowler] += 1

            if wtype == "caught" and fielder:
                catches[fielder] += 1
                all_players.add(fielder)
            elif wtype == "caught and bowled":
                catches[bowler] += 1
            elif wtype == "stumped" and fielder:
                stumpings[fielder] += 1
                all_players.add(fielder)
            elif wtype == "run out" and fielder:
                run_outs[fielder] += 1
                all_players.add(fielder)

    # Maidens per bowler
    maidens: dict[str, int] = defaultdict(int)
    for (_, _, bowler), (l_balls, r_conc) in over_stats.items():
        if l_balls >= 6 and r_conc == 0:
            maidens[bowler] += 1

    # Score each player
    bat_cfg = cfg["batting"]
    bowl_cfg = cfg["bowling"]
    fld_cfg = cfg["fielding"]
    other_cfg = cfg["other"]
    xi_bonus = float(other_cfg["starting_xi"]["value"]) if cfg.get("include_starting_xi_bonus", True) else 0.0
    xi_set = set(players)

    results: dict[str, PointsBreakdown] = {}
    for p in sorted(all_players):
        detail: dict[str, float] = {}
        bat_pts = 0.0
        bowl_pts = 0.0
        fld_pts = 0.0
        bonus_pts = 0.0

        # Starting XI
        if p in xi_set and xi_bonus:
            bonus_pts += xi_bonus
            detail["starting_xi"] = xi_bonus

        # Batting
        r = bat_runs[p]
        b = bat_balls[p]
        if r > 0:
            pts = r * float(bat_cfg["run"]["value"])
            bat_pts += pts
            detail["runs"] = pts
        if bat_fours[p] > 0:
            pts = bat_fours[p] * float(bat_cfg["boundary_bonus"]["value"])
            bat_pts += pts
            detail["fours_bonus"] = pts
        if bat_sixes[p] > 0:
            pts = bat_sixes[p] * float(bat_cfg["six_bonus"]["value"])
            bat_pts += pts
            detail["sixes_bonus"] = pts

        # Milestone bonus (non-stacking, highest tier)
        for tier in sorted(bat_cfg["milestone_bonuses"], key=lambda t: t["min_runs"], reverse=True):
            if r >= tier["min_runs"]:
                pts = float(tier["value"])
                bat_pts += pts
                detail["milestone_bonus"] = pts
                break

        # Duck
        if p in dismissed and r == 0:
            pts = float(bat_cfg["duck"]["value"])
            bat_pts += pts
            detail["duck"] = pts

        # Strike rate
        sr_cfg = bat_cfg["strike_rate"]
        if b >= sr_cfg["min_balls"]:
            sr = (r / b) * 100.0
            for tier in sr_cfg["tiers"]:
                if tier["min_sr"] <= sr <= tier["max_sr"]:
                    pts = float(tier["value"])
                    bat_pts += pts
                    detail["strike_rate_bonus"] = pts
                    break

        # Bowling
        lb = bowl_legal_balls[p]
        if bowl_dots[p] > 0:
            pts = bowl_dots[p] * float(bowl_cfg["dot_ball"]["value"])
            bowl_pts += pts
            detail["dot_balls"] = pts
        if bowl_wickets[p] > 0:
            pts = bowl_wickets[p] * float(bowl_cfg["wicket_excluding_run_out"]["value"])
            bowl_pts += pts
            detail["wickets"] = pts
        if bowl_lbw_bowled[p] > 0:
            pts = bowl_lbw_bowled[p] * float(bowl_cfg["lbw_bowled_bonus"]["value"])
            bowl_pts += pts
            detail["lbw_bowled_bonus"] = pts
        if maidens[p] > 0:
            pts = maidens[p] * float(bowl_cfg["maiden_over"]["value"])
            bowl_pts += pts
            detail["maidens"] = pts

        # Wicket haul bonus (non-stacking)
        w = bowl_wickets[p]
        for tier in sorted(bowl_cfg["wicket_haul_bonuses"], key=lambda t: t["min_wickets"], reverse=True):
            if w >= tier["min_wickets"]:
                pts = float(tier["value"])
                bowl_pts += pts
                detail["wicket_haul_bonus"] = pts
                break

        # Economy rate
        econ_cfg = bowl_cfg["economy_rate"]
        if lb >= econ_cfg["min_overs"] * 6:
            econ = bowl_runs[p] / (lb / 6.0)
            for tier in econ_cfg["tiers"]:
                if tier["min_econ"] <= econ <= tier["max_econ"]:
                    pts = float(tier["value"])
                    bowl_pts += pts
                    detail["economy_bonus"] = pts
                    break

        # Fielding
        if catches[p] > 0:
            pts = catches[p] * float(fld_cfg["catch"]["value"])
            fld_pts += pts
            detail["catches"] = pts
        if catches[p] >= 3:
            pts = float(fld_cfg["three_catch_bonus"]["value"])
            fld_pts += pts
            detail["three_catch_bonus"] = pts
        if stumpings[p] > 0:
            pts = stumpings[p] * float(fld_cfg["stumping"]["value"])
            fld_pts += pts
            detail["stumpings"] = pts
        if run_outs[p] > 0:
            pts = run_outs[p] * float(fld_cfg["run_out_indirect"]["value"])
            fld_pts += pts
            detail["run_outs"] = pts

        total = bat_pts + bowl_pts + fld_pts + bonus_pts
        results[p] = PointsBreakdown(
            player_id=p,
            match_id=match_id,
            batting=bat_pts,
            bowling=bowl_pts,
            fielding=fld_pts,
            bonus=bonus_pts,
            total=total,
            detail=detail,
        )

    return results


def points_for_match(conn: sqlite3.Connection, match_id: int, scoring: dict[str, Any] | None = None) -> dict[str, PointsBreakdown]:
    """Load one match from SQLite and return per-player PointsBreakdown."""
    conn.row_factory = sqlite3.Row
    deliveries = [dict(r) for r in conn.execute("SELECT * FROM deliveries WHERE match_id = ?", (match_id,))]
    players = [r["player"] for r in conn.execute("SELECT player FROM match_players WHERE match_id = ?", (match_id,))]
    return compute_match_points(match_id, deliveries, players, scoring)
