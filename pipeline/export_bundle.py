"""Export compact precomputed JSON bundle for the offline-first browser extension."""
from __future__ import annotations

import json
import sqlite3
import sys
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT_DIR))

from ai.explain import explain
from engine.aggregates import compute_venue_profiles, ensure_player_match_points, infer_player_roles
from engine.captain import rank_captains
from engine.config import load_app_config, load_scoring_config
from engine.matchups import get_matchup
from engine.normalize import canonical_team, canonical_venue
from engine.verdict import build_verdict

COMMON_ALIASES = {
    "Virat Kohli": "V Kohli",
    "Sai Sudharsan": "B Sai Sudharsan",
    "Jos Buttler": "JC Buttler",
    "Josh Hazlewood": "JR Hazlewood",
    "Kagiso Rabada": "K Rabada",
    "Rajat Patidar": "RM Patidar",
    "Krunal Pandya": "KH Pandya",
    "Bhuvneshwar Kumar": "B Kumar",
    "Jitesh Sharma": "JM Sharma",
    "Tim David": "TH David",
    "Jason Holder": "JO Holder",
    "Prasidh Krishna": "M Prasidh Krishna",
    "Devdutt Padikkal": "D Padikkal",
    "Romario Shepherd": "R Shepherd",
    "Rahul Tewatia": "R Tewatia",
    "Venkatesh Iyer": "VR Iyer",
    "Sanju Samson": "SV Samson",
    "Yashasvi Jaiswal": "YBK Jaiswal",
    "Jasprit Bumrah": "JJ Bumrah",
    "Rohit Sharma": "RG Sharma",
    "Suryakumar Yadav": "SA Yadav",
    "Hardik Pandya": "HH Pandya",
    "Sunil Narine": "SP Narine",
    "Andre Russell": "AD Russell",
    "Travis Head": "TM Head",
    "Heinrich Klaasen": "H Klaasen",
    "Pat Cummins": "PJ Cummins",
    "Mitchell Starc": "MA Starc",
    "Rishabh Pant": "RR Pant",
    "Shreyas Iyer": "SS Iyer",
    "Axar Patel": "AR Patel",
    "Yuzvendra Chahal": "YS Chahal",
    "Ravindra Jadeja": "RA Jadeja",
    "Ruturaj Gaikwad": "RD Gaikwad",
    "Shimron Hetmyer": "SO Hetmyer",
    "Riyan Parag": "R Parag",
    "Jofra Archer": "JC Archer",
    "Trent Boult": "TA Boult",
    "Tilak Varma": "NT Tilak Varma",
    "Rinku Singh": "RK Singh",
    "Varun Chakravarthy": "CV Varun",
    "Varun Chakaravarthy": "CV Varun",
    "Vaibhav Sooryavanshi": "V Suryavanshi",
    "Vaibhav Suryavanshi": "V Suryavanshi",
    "Dasun Shanaka": "MD Shanaka",
    "Phil Salt": "PD Salt",
}


def export_bundle(conn: sqlite3.Connection, out_path: Path, cfg: dict[str, Any] | None = None) -> dict[str, Any]:
    app_cfg = cfg or load_app_config()
    scoring_cfg = load_scoring_config()
    ensure_player_match_points(conn)
    roles = infer_player_roles(conn)
    venue_profiles = compute_venue_profiles(conn, min_year=2022)

    # Active players (appeared in 2023-2026)
    active_rows = conn.execute(
        "SELECT DISTINCT player, team FROM player_match_points WHERE season_year >= 2023 ORDER BY date DESC"
    ).fetchall()
    latest_team: dict[str, str] = {}
    for p, t in active_rows:
        if p not in latest_team and t:
            latest_team[p] = t

    active_players = [(p, latest_team.get(p, "")) for p in sorted(latest_team.keys())]

    # Rank all active players on a neutral baseline for quick lookup
    picks = rank_captains(conn, active_players, venue="", cfg=app_cfg)
    players_out: dict[str, Any] = {}
    for pk in picks:
        players_out[pk.player_id] = {
            "id": pk.player_id,
            "team": pk.team,
            "role": roles.get(pk.player_id, "BAT"),
            "expectedPoints": round(pk.expected_points, 1),
            "low": pk.low,
            "high": pk.high,
            "confidence": pk.confidence,
            "matchesPlayed": pk.matches_played,
            "drivers": pk.drivers,
        }

    # Top matchups among active players (balls >= 6)
    active_set = set(players_out.keys())
    pair_rows = conn.execute(
        """
        SELECT batter, bowler, COUNT(*) as balls
        FROM deliveries
        WHERE innings <= 2 AND wides = 0
        GROUP BY batter, bowler
        HAVING balls >= 6
        ORDER BY balls DESC
        LIMIT 2500
        """
    ).fetchall()

    matchups_out: dict[str, Any] = {}
    for batter, bowler, _ in pair_rows:
        if batter in active_set and bowler in active_set:
            mu = get_matchup(conn, batter, bowler, cfg=app_cfg)
            # Determine dominant phase (PP / MID / DEATH) for this pair
            ph_rows = conn.execute(
                """
                SELECT
                    CASE
                        WHEN over BETWEEN 1 AND 6 THEN 'PP'
                        WHEN over BETWEEN 7 AND 15 THEN 'MID'
                        ELSE 'DEATH'
                    END AS ph,
                    COUNT(*) as c
                FROM deliveries
                WHERE innings <= 2 AND wides = 0 AND batter = ? AND bowler = ?
                GROUP BY ph
                ORDER BY c DESC
                LIMIT 1
                """,
                (batter, bowler),
            ).fetchone()
            dom_phase = ph_rows[0] if ph_rows else "MID"
            key = f"{batter}||{bowler}"
            matchups_out[key] = {
                "balls": mu.balls,
                "runs": mu.runs,
                "dismissals": mu.dismissals,
                "rawSR": round(mu.raw_strike_rate, 1),
                "shrunkSR": round(mu.shrunk_strike_rate, 1),
                "shrunkDisRate": round(mu.shrunk_dismissal_rate, 4),
                "confidence": mu.confidence,
                "phase": dom_phase,
            }

    # All IPL 2026 season matches (covers every match on iplt20.com 2026 archive)
    recent_matches = conn.execute(
        "SELECT match_id, date, venue, team1, team2 FROM matches WHERE season_year = 2026 ORDER BY date DESC, match_id DESC"
    ).fetchall()
    sample_matches = []
    for mid, mdate, venue, t1, t2 in recent_matches:
        c_venue = canonical_venue(venue)
        c_t1 = canonical_team(t1)
        c_t2 = canonical_team(t2)
        squad = [
            {"player": r[0], "team": canonical_team(r[1]), "role": roles.get(r[0], "BAT")}
            for r in conn.execute("SELECT player, team FROM match_players WHERE match_id = ?", (mid,))
        ]
        # Compute match-specific captain rankings (strictly pre-match)
        match_picks = rank_captains(
            conn,
            [(s["player"], s["team"]) for s in squad],
            venue=c_venue,
            before_date=mdate,
            cfg=app_cfg,
        )
        # Attach actual realized points ONLY for post-match display validation (never used in ranking)
        actual_map = {
            r[0]: round(float(r[1]), 1)
            for r in conn.execute(
                "SELECT player, total FROM player_match_points WHERE match_id = ?",
                (mid,),
            )
        }
        enriched_rankings = []
        for p in match_picks:
            d = p.to_dict()
            if p.player_id in actual_map:
                d["actualPoints"] = actual_map[p.player_id]
            enriched_rankings.append(d)

        # Generate grounded Captain's Brief & 60-second Verdict for #1 pick (offline-safe)
        top_pick_dict = match_picks[0].to_dict() if match_picks else None
        brief = explain(top_pick_dict, api_key=None) if top_pick_dict else {"text": "", "grounded": True}
        v_profile = venue_profiles.get(c_venue)
        verdict = build_verdict(enriched_rankings, venue_profile=v_profile, cfg=app_cfg)

        sample_matches.append({
            "matchId": mid,
            "date": mdate,
            "venue": c_venue,
            "venueProfile": v_profile,
            "team1": c_t1,
            "team2": c_t2,
            "squad": squad,
            "captainRankings": enriched_rankings,
            "captainsBrief": brief,
            "verdict": verdict,
        })

    # Load backtest & insight summaries if present
    bt_path = ROOT_DIR / app_cfg["paths"]["backtest_results"]
    backtest_summary = {}
    if bt_path.exists():
        with open(bt_path, encoding="utf-8") as f:
            backtest_summary = json.load(f)

    insight_path = ROOT_DIR / "data" / "processed" / "small_sample_insight.json"
    insight_summary = {}
    if insight_path.exists():
        with open(insight_path, encoding="utf-8") as f:
            insight_summary = json.load(f)

    bundle = {
        "app": app_cfg["app_name"],
        "rulesetVersion": scoring_cfg["ruleset_version"],
        "playerCount": len(players_out),
        "matchupCount": len(matchups_out),
        "backtest": backtest_summary,
        "insight": insight_summary,
        "aliases": {k: v for k, v in COMMON_ALIASES.items() if v in players_out},
        "sampleMatches": sample_matches,
        "players": players_out,
        "matchups": matchups_out,
    }

    out_path.parent.mkdir(parents=True, exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(bundle, f, separators=(",", ":"))
    return {
        "players": len(players_out),
        "matchups": len(matchups_out),
        "sample_matches": len(sample_matches),
        "bytes": out_path.stat().st_size,
    }


def main() -> None:
    cfg = load_app_config()
    db_path = ROOT_DIR / cfg["paths"]["sqlite_db"]
    out_path = ROOT_DIR / cfg["paths"]["extension_bundle"]
    conn = sqlite3.connect(str(db_path))
    stats = export_bundle(conn, out_path, cfg)
    conn.close()
    print(f"Exported bundle to {out_path}: {stats}")


if __name__ == "__main__":
    main()
