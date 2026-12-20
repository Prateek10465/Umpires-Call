"""Leakage-free historical backtest comparing captain selection strategies."""
from __future__ import annotations

import json
import math
import random
import sqlite3
import sys
from collections import defaultdict
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT_DIR))

from engine.aggregates import ensure_player_match_points
from engine.config import load_app_config, load_scoring_config
from engine.normalize import canonical_venue
from engine.shrinkage import expected_points_interval, shrink_rate

DEFAULT_LEAGUE_PRIOR = 51.0
BOOTSTRAP_ITERATIONS = 2000


def _bootstrap_mean_ci(values: list[float], seed: int, digits: int = 2) -> dict[str, float]:
    """Return a deterministic percentile 95% bootstrap interval for a sample mean."""
    if not values:
        return {"low": 0.0, "high": 0.0}
    if len(values) == 1:
        value = round(float(values[0]), digits)
        return {"low": value, "high": value}

    rng = random.Random(seed)
    sample_size = len(values)
    means = sorted(
        sum(values[rng.randrange(sample_size)] for _ in range(sample_size)) / sample_size
        for _ in range(BOOTSTRAP_ITERATIONS)
    )
    lower_idx = int((BOOTSTRAP_ITERATIONS - 1) * 0.025)
    upper_idx = int((BOOTSTRAP_ITERATIONS - 1) * 0.975)
    return {
        "low": round(means[lower_idx], digits),
        "high": round(means[upper_idx], digits),
    }


def run_backtest(
    conn: sqlite3.Connection,
    seasons: list[int] | None = None,
    cfg: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Replay matches chronologically using strictly pre-match history (date < match.date)."""
    app_cfg = cfg or load_app_config()
    ensure_player_match_points(conn)
    target_seasons = set(seasons or [2022, 2023, 2024, 2025, 2026])

    cm_cfg = app_cfg["captain_model"]
    window = int(cm_cfg["recent_matches_window"])
    decay = float(cm_cfg["recent_decay"])
    weights = cm_cfg["weights"]
    prior_venue = float(app_cfg["shrinkage"]["prior_matches_venue"])

    # Load all matches chronologically
    matches = conn.execute(
        "SELECT match_id, date, season_year, venue FROM matches ORDER BY date ASC, match_id ASC"
    ).fetchall()

    # Load all precomputed player_match_points grouped by match_id
    pmp_by_match: dict[int, list[tuple[str, float, int]]] = defaultdict(list)
    for r in conn.execute("SELECT match_id, player, total, legal_balls FROM player_match_points"):
        pmp_by_match[int(r[0])].append((r[1], float(r[2]), int(r[3])))

    # Running pre-match history (updated ONLY AFTER each match date batch)
    player_history: dict[str, list[tuple[int, str, float]]] = defaultdict(list)  # player -> [(season, venue, total)]
    league_sum = 0.0
    league_count = 0
    rng = random.Random(42)

    strategies = [
        "umpire_model",
        "season_avg",
        "career_avg",
        "random",
        "no_recent_form",
        "no_venue_adjustment",
        "no_empirical_bayes_shrinkage",
    ]
    realized_pts: dict[str, list[float]] = {s: [] for s in strategies}
    realized_top3: dict[str, list[float]] = {s: [] for s in strategies}
    top3_hits: dict[str, int] = {s: 0 for s in strategies}
    eval_matches = 0
    per_season: dict[int, dict[str, list[float]]] = defaultdict(lambda: {s: [] for s in strategies})
    interval_observations: list[tuple[float, float, float, int]] = []

    # Group matches by date so same-day matches never leak into each other
    by_date: dict[str, list[tuple[int, int, str]]] = defaultdict(list)
    for mid, mdate, sy, venue in matches:
        by_date[mdate].append((int(mid), int(sy), canonical_venue(venue)))

    for mdate in sorted(by_date.keys()):
        day_matches = by_date[mdate]
        league_prior = (league_sum / league_count) if league_count >= 50 else DEFAULT_LEAGUE_PRIOR
        # 1. Evaluate all matches on mdate using ONLY history from < mdate
        for mid, sy, venue in day_matches:
            squad_pts = pmp_by_match.get(mid, [])
            if len(squad_pts) < 6:
                continue
            if sy in target_seasons:
                eval_matches += 1
                actual_map = {p: pts for p, pts, _ in squad_pts}
                top3_players = {
                    p for p, _, _ in sorted(squad_pts, key=lambda x: x[1], reverse=True)[:3]
                }

                # Score each player under each strategy
                model_scores: list[tuple[str, float]] = []
                season_scores: list[tuple[str, float]] = []
                career_scores: list[tuple[str, float]] = []
                no_recent_scores: list[tuple[str, float]] = []
                no_venue_scores: list[tuple[str, float]] = []
                no_shrinkage_scores: list[tuple[str, float]] = []
                model_intervals: dict[str, tuple[float, float, int]] = {}

                for p, _, _ in squad_pts:
                    hist = player_history.get(p, [])
                    n = len(hist)
                    if n == 0:
                        model_scores.append((p, league_prior))
                        no_recent_scores.append((p, league_prior))
                        no_venue_scores.append((p, league_prior))
                        no_shrinkage_scores.append((p, league_prior))
                        model_intervals[p] = (*expected_points_interval(league_prior, 26.0, 0), 0)
                        season_scores.append((p, 0.0))
                        career_scores.append((p, 0.0))
                        continue

                    totals = [h[2] for h in hist]
                    career_mean = sum(totals) / n
                    career_shrunk = shrink_rate(sum(totals), n, league_prior, 5.0)
                    if n > 1:
                        variance = sum((value - career_mean) ** 2 for value in totals) / (n - 1)
                        std_points = math.sqrt(variance)
                    else:
                        std_points = 26.0

                    # Recent form (most recent first)
                    recent_slice = list(reversed(totals[-window:]))
                    w_sum = 0.0
                    v_sum = 0.0
                    for idx, val in enumerate(recent_slice):
                        w = decay ** idx
                        w_sum += w
                        v_sum += w * val
                    recent_form = v_sum / w_sum

                    # Venue adjustment
                    v_totals = [h[2] for h in hist if h[1] == venue]
                    venue_mean = sum(v_totals) / len(v_totals) if v_totals else career_mean
                    if v_totals:
                        v_shrunk = shrink_rate(sum(v_totals), len(v_totals), career_shrunk, prior_venue)
                        v_adj = v_shrunk - career_shrunk
                    else:
                        v_adj = 0.0

                    m_score = (
                        weights["recent_form"] * recent_form
                        + weights["career_baseline"] * career_shrunk
                        + weights["venue_adjustment"] * (career_shrunk + v_adj)
                    )
                    model_scores.append((p, m_score))
                    no_recent_scores.append((
                        p,
                        weights["career_baseline"] * career_shrunk
                        + weights["venue_adjustment"] * (career_shrunk + v_adj),
                    ))
                    no_venue_scores.append((
                        p,
                        weights["recent_form"] * recent_form
                        + (weights["career_baseline"] + weights["venue_adjustment"]) * career_shrunk,
                    ))
                    no_shrinkage_scores.append((
                        p,
                        weights["recent_form"] * recent_form
                        + weights["career_baseline"] * career_mean
                        + weights["venue_adjustment"] * venue_mean,
                    ))
                    model_intervals[p] = (*expected_points_interval(m_score, std_points, n), n)

                    s_totals = [h[2] for h in hist if h[0] == sy]
                    s_avg = (sum(s_totals) / len(s_totals)) if s_totals else career_mean
                    season_scores.append((p, s_avg))
                    career_scores.append((p, career_mean))

                picks = {
                    "umpire_model": max(model_scores, key=lambda x: x[1])[0],
                    "season_avg": max(season_scores, key=lambda x: x[1])[0],
                    "career_avg": max(career_scores, key=lambda x: x[1])[0],
                    "random": rng.choice(squad_pts)[0],
                    "no_recent_form": max(no_recent_scores, key=lambda x: x[1])[0],
                    "no_venue_adjustment": max(no_venue_scores, key=lambda x: x[1])[0],
                    "no_empirical_bayes_shrinkage": max(no_shrinkage_scores, key=lambda x: x[1])[0],
                }
                for strat, chosen in picks.items():
                    pts = actual_map[chosen]
                    realized_pts[strat].append(pts)
                    per_season[sy][strat].append(pts)
                    was_top3 = chosen in top3_players
                    realized_top3[strat].append(float(was_top3))
                    if was_top3:
                        top3_hits[strat] += 1
                chosen_model = picks["umpire_model"]
                interval_low, interval_high, history_count = model_intervals[chosen_model]
                interval_observations.append((
                    actual_map[chosen_model],
                    interval_low,
                    interval_high,
                    history_count,
                ))

        # 2. Update history AFTER all matches on mdate are evaluated (skip rain-shortened < 180 legal balls)
        for mid, sy, venue in day_matches:
            for p, pts, l_balls in pmp_by_match.get(mid, []):
                if l_balls >= 180:
                    player_history[p].append((sy, venue, pts))
                    league_sum += pts
                    league_count += 1

    summary: dict[str, Any] = {
        "ruleset_version": load_scoring_config()["ruleset_version"],
        "seasons": sorted(target_seasons),
        "matches_evaluated": eval_matches,
        "strategies": {},
        "per_season_mean": {},
        "per_season_ci95": {},
        "paired_lifts": {},
        "interval_calibration": {},
        "bootstrap_iterations": BOOTSTRAP_ITERATIONS,
    }
    for strat_idx, strat in enumerate(strategies):
        pts_list = realized_pts[strat]
        mean_pts = round(sum(pts_list) / len(pts_list), 2) if pts_list else 0.0
        hit_rate = round(top3_hits[strat] / eval_matches * 100.0, 2) if eval_matches else 0.0
        summary["strategies"][strat] = {
            "meanCaptainPoints": mean_pts,
            "meanCaptainPoints2x": round(mean_pts * 2.0, 2),
            "top3HitRatePct": hit_rate,
            "meanCaptainPointsCI95": _bootstrap_mean_ci(pts_list, 100 + strat_idx),
            "top3HitRateCI95Pct": {
                key: round(value * 100.0, 2)
                for key, value in _bootstrap_mean_ci(realized_top3[strat], 200 + strat_idx, digits=4).items()
            },
        }

    for sy in sorted(per_season.keys()):
        summary["per_season_mean"][str(sy)] = {
            strat: round(sum(vals) / len(vals), 2) if vals else 0.0
            for strat, vals in per_season[sy].items()
        }
        summary["per_season_ci95"][str(sy)] = {
            strat: _bootstrap_mean_ci(vals, 1000 + sy * 10 + idx)
            for idx, (strat, vals) in enumerate(per_season[sy].items())
        }

    model_results = realized_pts["umpire_model"]
    comparisons = (
        "season_avg",
        "career_avg",
        "random",
        "no_recent_form",
        "no_venue_adjustment",
        "no_empirical_bayes_shrinkage",
    )
    for idx, baseline in enumerate(comparisons):
        paired_differences = [
            model_points - baseline_points
            for model_points, baseline_points in zip(model_results, realized_pts[baseline])
        ]
        summary["paired_lifts"][baseline] = {
            "meanPoints": round(sum(paired_differences) / len(paired_differences), 2)
            if paired_differences else 0.0,
            "meanPointsCI95": _bootstrap_mean_ci(paired_differences, 300 + idx),
        }

    confidence_groups: dict[str, list[tuple[float, float, float]]] = {
        "low": [],
        "medium": [],
        "high": [],
    }
    for actual, low, high, history_count in interval_observations:
        confidence = "high" if history_count >= 15 else "medium" if history_count >= 5 else "low"
        confidence_groups[confidence].append((actual, low, high))
    overall_covered = [
        1.0 if low <= actual <= high else 0.0
        for actual, low, high, _ in interval_observations
    ]
    overall_widths = [high - low for _, low, high, _ in interval_observations]
    summary["interval_calibration"] = {
        "interpretation": "Observed empirical coverage of the model's displayed low-high ranges; not a nominal probability guarantee.",
        "matches": len(interval_observations),
        "coveragePct": round(sum(overall_covered) / len(overall_covered) * 100.0, 2)
        if overall_covered else 0.0,
        "meanWidthPoints": round(sum(overall_widths) / len(overall_widths), 2)
        if overall_widths else 0.0,
        "byConfidence": {
            confidence: {
                "matches": len(observations),
                "coveragePct": round(
                    sum(1.0 if low <= actual <= high else 0.0 for actual, low, high in observations)
                    / len(observations) * 100.0,
                    2,
                ) if observations else 0.0,
                "meanWidthPoints": round(
                    sum(high - low for _, low, high in observations) / len(observations),
                    2,
                ) if observations else 0.0,
            }
            for confidence, observations in confidence_groups.items()
        },
    }

    return summary


def main() -> None:
    cfg = load_app_config()
    db_path = ROOT_DIR / cfg["paths"]["sqlite_db"]
    out_path = ROOT_DIR / cfg["paths"]["backtest_results"]
    conn = sqlite3.connect(str(db_path))
    res = run_backtest(conn, cfg=cfg)
    conn.close()
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(res, f, indent=2)
    print(json.dumps(res, indent=2))


if __name__ == "__main__":
    main()
