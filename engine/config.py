"""Configuration loader for scoring rules and application settings."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
CONFIG_DIR = ROOT_DIR / "config"


def load_scoring_config(path: Path | None = None) -> dict[str, Any]:
    target = path or (CONFIG_DIR / "scoring.json")
    with open(target, encoding="utf-8") as f:
        return json.load(f)


def load_app_config(path: Path | None = None) -> dict[str, Any]:
    target = path or (CONFIG_DIR / "app.json")
    with open(target, encoding="utf-8") as f:
        return json.load(f)
