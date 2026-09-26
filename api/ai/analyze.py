"""POST /api/analyze: frames of one short video → Inventory."""

import base64
import binascii
import time

from ai import detector, prompts
from ai.llm import DEADLINE_S, AiError, Image, complete
from ai.schemas import LlmAnalysis, analysis_texts, known_numbers, require_language, seen_line, to_detected
from models import AnalyzeRequest, ErrorCode, Inventory, StainMark, assign_ids

# Stain detection is the hard part; tune with eval.py against latency [PROVISIONAL].
EFFORT = "medium"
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
    """Our on-device detector's marks, for the model to check. It decides: the detector is often wrong."""
    if not marks:
        return ""
    found = "; ".join(f"{m.side.value}, {m.zone.value}, {m.score:.2f}" for m in marks)
    return (
        f"A small stain detector on the phone marked possible stains (side, zone of that side's first frame, how "
        f"sure): {found}. It is often fooled by prints, shadows and glare, and it misses faint stains: look closely "
        "at those spots in every frame, and give the stain_score you see yourself."
    )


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
                None, [frames, found, stain_hints(request.stain_marks), seen_line(request.seen), "List the garments."]
            )
        ),
        output=LlmAnalysis,
        effort=EFFORT,
        images=[*front, *back, *scan],
        deadline_s=DEADLINE_S - (time.monotonic() - started),
        check=lambda result: require_language(request.lang, analysis_texts(result)),
    )
    detected = [to_detected(g, back_seen=bool(back), lang=request.lang) for g in analysis.garments]
    numbers = known_numbers([g.seen_as for g in analysis.garments], request.seen)
    return Inventory(items=assign_ids(detected, numbers), frame_issues=analysis.frame_issues)
