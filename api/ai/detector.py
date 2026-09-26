"""Version 2: a garment detector (api4.ai Fashion) looks at the first frame before Gemini, as a second opinion.

On only with FASHION_DETECTOR=api4ai and a key: API4AI_KEY (portal.api4.ai) or RAPIDAPI_KEY (RapidAPI). Its
findings go into the analysis prompt as hints; Gemini still decides. Any failure, or no key, means no hints:
the analysis runs as in version 1. The frame stays in memory, and only timings and outcomes are logged.
"""

import base64
import os
import time
from typing import NamedTuple

import httpx

from logs import log_model_call
from models import Zone

TIMEOUT_S = 5.0  # the analysis has a 25 s deadline in all: the detector gets a small part of it
MIN_SCORE = 0.5
NAME = "api4ai-fashion"
# Row by row, as in models.Zone.
ZONES = [
    [Zone.TOP_LEFT, Zone.TOP_CENTER, Zone.TOP_RIGHT],
    [Zone.MID_LEFT, Zone.CENTER, Zone.MID_RIGHT],
    [Zone.BOTTOM_LEFT, Zone.BOTTOM_CENTER, Zone.BOTTOM_RIGHT],
]


class Detection(NamedTuple):
    label: str
    score: float
    zone: Zone | None


def enabled() -> bool:
    return os.getenv("FASHION_DETECTOR") == "api4ai" and bool(_endpoint())


def _endpoint() -> tuple[str, dict[str, str]] | None:
    if key := (os.getenv("API4AI_KEY") or "").strip():
        return "https://api4ai.cloud/fashion/v2/results", {"X-API-KEY": key}
    if key := (os.getenv("RAPIDAPI_KEY") or "").strip():
        host = "fashion4.p.rapidapi.com"
        return f"https://{host}/v2/results", {"X-RapidAPI-Key": key, "X-RapidAPI-Host": host}
    return None


def zone_of(box: list[float]) -> Zone | None:
    """The 3 by 3 cell holding the centre of a box [x, y, width, height], all 0 to 1 across the image."""
    try:
        x, y, width, height = (float(v) for v in box[:4])
    except (TypeError, ValueError):
        return None
    col, row = (min(2, max(0, int(centre * 3))) for centre in (x + width / 2, y + height / 2))
    return ZONES[row][col]


def parse(body: dict) -> list[Detection]:
    """results[0].entities[0].objects[]: each with a box and entities[0].classes {label: score}."""
    detections = []
    try:
        objects = body["results"][0]["entities"][0]["objects"]
    except (KeyError, IndexError, TypeError):
        return []
    for found in objects:
        try:
            label, score = max(found["entities"][0]["classes"].items(), key=lambda item: item[1])
        except (KeyError, IndexError, TypeError, ValueError, AttributeError):
            continue
        if float(score) >= MIN_SCORE:
            detections.append(Detection(str(label), float(score), zone_of(found.get("box") or [])))
    return detections


def detect(media_type: str, image_b64: str) -> list[Detection]:
    """What the detector sees in one frame; empty when it is off, slow or fails."""
    endpoint = _endpoint()
    if not endpoint:
        return []
    url, headers = endpoint
    started, outcome = time.monotonic(), "ok"
    try:
        response = httpx.post(
            url,
            headers=headers,
            files={"image": ("frame.jpg", base64.b64decode(image_b64), media_type)},
            timeout=TIMEOUT_S,
        )
        response.raise_for_status()
        return parse(response.json())
    except httpx.HTTPStatusError as error:
        outcome = f"http {error.response.status_code}"
    except (httpx.HTTPError, ValueError) as error:
        outcome = type(error).__name__
    finally:
        log_model_call(NAME, outcome, (time.monotonic() - started) * 1000)
    return []


def hints(detections: list[Detection]) -> str:
    """The detector's findings for the analysis prompt, or nothing."""
    if not detections:
        return ""
    found = "; ".join(f"{d.label} {d.score:.2f}" + (f" at {d.zone.value}" if d.zone else "") for d in detections)
    return (
        f"A garment detector, another model, looked at frame 1 and found: {found}. It is usually right that "
        "something is there, but it can miss garments, find one twice, and its names are coarse (a 'top' may be "
        "a t-shirt or a blouse). Use it as a second opinion: check each one against the cues in the frames, and "
        "list only what you see."
    )
