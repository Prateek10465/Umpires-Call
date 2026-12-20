"""Grounded Captain's Brief explainer with numeric validation and offline fallback."""
from __future__ import annotations

import json
import os
import re
import urllib.request
from typing import Any


def _extract_numbers(text: str) -> set[str]:
    return set(re.findall(r"-?\d+(?:\.\d+)?", text))


def validate_grounded_numbers(candidate_text: str, evidence_packet: dict[str, Any]) -> bool:
    """Verify every number in candidate_text appears in the serialized evidence_packet."""
    allowed_nums = _extract_numbers(json.dumps(evidence_packet))
    # Also allow integer versions of floats in evidence (e.g. "54.0" -> "54")
    expanded = set(allowed_nums)
    for n in allowed_nums:
        if n.endswith(".0"):
            expanded.add(n[:-2])
    found = _extract_numbers(candidate_text)
    return found.issubset(expanded)


def template_explain(pick: dict[str, Any], matchups: list[dict[str, Any]] | None = None) -> str:
    """Deterministic, 100%-grounded Captain's Brief using only engine outputs."""
    drivers = {d["label"]: d["value"] for d in pick.get("drivers", [])}
    parts = [
        f"Captain pick: {pick['playerId']} ({pick.get('team', 'Squad')}) — "
        f"projected {pick['expectedPoints']} pts [range {pick['low']}–{pick['high']}, "
        f"{pick['confidence']} confidence across {pick.get('matchesPlayed', 0)} matches]."
    ]
    driver_str = ", ".join(f"{k}: {v}" for k, v in drivers.items())
    if driver_str:
        parts.append(f"Key drivers: {driver_str}.")

    if matchups:
        top_mu = matchups[0]
        parts.append(
            f"Key matchup vs {top_mu['bowlerId']}: {top_mu['runs']} runs off {top_mu['balls']} balls "
            f"(shrunk SR {top_mu['shrunkStrikeRate']}, {top_mu['confidence']} confidence)."
        )
    return " ".join(parts)


def explain(
    pick: dict[str, Any],
    matchups: list[dict[str, Any]] | None = None,
    api_key: str | None = None,
) -> dict[str, Any]:
    """Generate a grounded Captain's Brief; falls back to template if offline or ungrounded."""
    evidence = {"pick": pick, "matchups": matchups or []}
    key = api_key or os.environ.get("OPENAI_API_KEY")
    if not key:
        return {"text": template_explain(pick, matchups), "source": "template_offline", "grounded": True}

    prompt = (
        "You are a concise fantasy cricket analyst. Write a 2-sentence Captain's Brief using ONLY "
        "numbers present in the JSON evidence below. Do not invent any statistics.\n\n"
        f"EVIDENCE:\n{json.dumps(evidence)}"
    )
    try:
        req = urllib.request.Request(
            "https://api.openai.com/v1/chat/completions",
            data=json.dumps({
                "model": "gpt-4o-mini",
                "messages": [{"role": "user", "content": prompt}],
                "temperature": 0.2,
                "max_tokens": 180,
            }).encode("utf-8"),
            headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
        )
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        text = data["choices"][0]["message"]["content"].strip()
        if validate_grounded_numbers(text, evidence):
            return {"text": text, "source": "llm_validated", "grounded": True}
        return {"text": template_explain(pick, matchups), "source": "template_validation_fallback", "grounded": True}
    except Exception:
        return {"text": template_explain(pick, matchups), "source": "template_error_fallback", "grounded": True}
