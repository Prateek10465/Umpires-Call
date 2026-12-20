"""Cached ElevenLabs TTS wrapper with graceful offline fallback."""
from __future__ import annotations

import hashlib
import json
import os
import urllib.request
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
CACHE_DIR = ROOT_DIR / "data" / "processed" / "tts_cache"


def speak(text: str, voice_id: str = "21m00Tcm4TlvDq8ikWAM", api_key: str | None = None) -> Path | None:
    """Synthesize speech via ElevenLabs and cache by text hash; returns None if offline."""
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    digest = hashlib.sha256(f"{voice_id}:{text}".encode("utf-8")).hexdigest()[:16]
    out_file = CACHE_DIR / f"{digest}.mp3"
    if out_file.exists():
        return out_file

    key = api_key or os.environ.get("ELEVENLABS_API_KEY")
    if not key:
        return None

    url = f"https://api.elevenlabs.io/v1/text-to-speech/{voice_id}"
    payload = json.dumps({
        "text": text,
        "model_id": "eleven_flash_v2_5",
    }).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=payload,
        headers={
            "xi-api-key": key,
            "Content-Type": "application/json",
            "Accept": "audio/mpeg",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            out_file.write_bytes(resp.read())
        return out_file
    except Exception:
        return None
