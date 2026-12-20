"""Empirical-Bayes shrinkage and uncertainty helpers."""
from __future__ import annotations

import math
from typing import Any


def shrink_rate(
    observed_events: float,
    trials: float,
    prior_rate: float,
    prior_strength: float,
) -> float:
    """Shrink an observed rate toward a prior rate using Beta-Binomial / pseudo-count shrinkage."""
    if trials <= 0:
        return prior_rate
    return (observed_events + prior_strength * prior_rate) / (trials + prior_strength)


def confidence_label(balls: int, thresholds: dict[str, int] | None = None) -> str:
    """Map sample size (balls faced) to a human-readable confidence label."""
    t = thresholds or {"high": 36, "medium": 12}
    if balls >= t.get("high", 36):
        return "high"
    if balls >= t.get("medium", 12):
        return "medium"
    return "low"


def expected_points_interval(
    expected_pts: float,
    std_pts: float,
    n_matches: int,
) -> tuple[float, float]:
    """Compute a conservative (low, high) expected-points interval.

    Smaller sample sizes widen the interval via 1 / sqrt(n + 1).
    """
    effective_std = std_pts if std_pts > 5.0 else 24.0
    uncertainty = effective_std * (0.45 + 0.85 / math.sqrt(max(n_matches, 0) + 1.0))
    low = round(max(0.0, expected_pts - uncertainty), 1)
    high = round(expected_pts + uncertainty, 1)
    return low, high
