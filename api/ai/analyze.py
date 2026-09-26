"""POST /api/analyze: frames of one short video → Inventory."""

import base64
import binascii
import os
import time

from ai import detector, prompts
from ai.llm import DEADLINE_S, AiError, Image, InvalidOutput, complete
from ai.schemas import (
    LlmAnalysis,
    analysis_texts,
    apply_marks,
    known_numbers,
    require_language,
    seen_line,
    to_detected,
)
from models import AnalyzeRequest, ErrorCode, Inventory, StainMark, assign_ids

# Stain detection is the hard part; tune with eval.py against latency [PROVISIONAL].
EFFORT = "medium"
# The demo lays out exactly this many garments: an answer with another count is asked again once, so the model
# never invents a garment or misses one. 0 turns it off. [PROVISIONAL] for the pitch.
EXPECTED_GARMENTS = int(os.getenv("EXPECTED_GARMENTS", "3"))
_SIGNATURES = {b"\xff\xd8\xff": "image/jpeg", b"\x89PNG": "image/png"}


def decode_image(image_b64: str) -> Image:
    """The camera sends each frame as a JPEG in base64 without a data: prefix (web/src/camera/CLAUDE.md)."""
    try:
        head = base64.b64decode(image_b64, validate=True)[:4]
    except (binascii.Error, ValueError) as error:
        raise AiError(ErrorCode.BAD_IMAGE) from error
    for signature, media_type in _SIGNATURES.items():
        if head.startswith(signature):
            return media_type, image_b64
    raise AiError(ErrorCode.BAD_IMAGE)


def stain_hints(marks: list[StainMark]) -> str:
    """Our on-device detector's marks, as a last check after the model's own judgment of every garment."""
    if not marks:
        return ""
    found = "; ".join(f"{m.side.value}, {m.zone.value}, {m.score:.2f}" for m in marks)
    return (
        "Judge every garment yourself first, across all the frames, as if nothing else had looked at them. Then, as a "
        f"last check only: a small stain detector on the phone marked (side, zone of that side's first frame, how "
        f"sure) {found}. It is often fooled by prints, shadows and glare, and misses faint stains. Look again at those "
        "spots: raise a stain_score only if you now see the stain there; a mark you cannot see changes nothing."
    )


def count_line() -> str:
    return (
        f"Exactly {EXPECTED_GARMENTS} garments are laid out: list exactly {EXPECTED_GARMENTS}."
        if EXPECTED_GARMENTS
        else ""
    )


def check_analysis(result: LlmAnalysis, request: AnalyzeRequest) -> None:
    """The answer's rules: the request's language, and the demo's number of garments."""
    require_language(request.lang, analysis_texts(result))
    if EXPECTED_GARMENTS and len(result.garments) != EXPECTED_GARMENTS:
        raise InvalidOutput


def analyze_frames(request: AnalyzeRequest) -> Inventory:
    started = time.monotonic()
    front = [decode_image(frame) for frame in request.images_b64]  # every frame, before the model is called
    back = [decode_image(frame) for frame in request.back_images_b64]
    scan = [decode_image(frame) for frame in request.scan_images_b64]
    frames = f"Frames 1 to {len(front)}: the front of the clothes."
    if back:
        frames += f" Frames {len(front) + 1} to {len(front) + len(back)}: the same clothes turned over where they lay."
    if scan:
        first = len(front) + len(back) + 1
        frames += f" Frames {first} to {first + len(scan) - 1}: small scan frames, taken while the phone moved."
    # Version 2: the detector's second opinion on the first frame, inside the same deadline.
    found = detector.hints(detector.detect(*front[0])) if detector.enabled() else ""
    analysis = complete(
        system=prompts.load("analyze", request.lang),
        prompt=" ".join(
            filter(
                None,
                [
                    frames,
                    found,
                    seen_line(request.seen),
                    count_line(),
                    "List the garments.",
                    stain_hints(request.stain_marks),
                ],
            )
        ),
        output=LlmAnalysis,
        effort=EFFORT,
        images=[*front, *back, *scan],
        deadline_s=DEADLINE_S - (time.monotonic() - started),
        check=lambda result: check_analysis(result, request),
    )
    detected = [to_detected(g, back_seen=bool(back), lang=request.lang) for g in analysis.garments]
    # The phone's detector as a safety net: only where the model saw no stain, and only up to "possible".
    detected = apply_marks(detected, request.stain_marks, back_seen=bool(back), lang=request.lang)
    numbers = known_numbers([g.seen_as for g in analysis.garments], request.seen)
    return Inventory(items=assign_ids(detected, numbers), frame_issues=analysis.frame_issues)
