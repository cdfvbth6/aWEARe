"""POST /api/analyze: frames of one short video → Inventory."""

import base64
import binascii
import os
import time

from ai import detector, prompts, stain_check
from ai.llm import DEADLINE_S, AiError, Image, InvalidOutput, complete
from ai.schemas import (
    LlmAnalysis,
    analysis_texts,
    known_numbers,
    require_language,
    seen_line,
    to_detected,
)
from models import AnalyzeRequest, ErrorCode, Inventory, assign_ids

# Stain detection is the hard part; tune with eval.py against latency [PROVISIONAL].
EFFORT = "medium"
# The demo lays out exactly this many garments per photo, of any kind and colour: an answer with another count is
# asked again once, so the model never invents a garment or misses one; the second answer is kept (`laid_out`),
# never refused. 0 lets the model count. [PROVISIONAL] for the demo, at the owner's request.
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


def count_line() -> str:
    if not EXPECTED_GARMENTS:
        return ""
    return f"Exactly {EXPECTED_GARMENTS} garments are laid out: list exactly {EXPECTED_GARMENTS}."


def check_analysis(result: LlmAnalysis, request: AnalyzeRequest, first_try: bool) -> None:
    """The answer's rules: the request's language, and on the first answer the demo's count. A second answer with
    another count is kept (`laid_out`), so a photo is not filmed again and again for a garment too many."""
    require_language(request.lang, analysis_texts(result))
    if first_try and EXPECTED_GARMENTS and len(result.garments) != EXPECTED_GARMENTS:
        raise InvalidOutput


def laid_out(garments: list) -> list:
    """A second answer with too many garments keeps the first EXPECTED_GARMENTS it listed (the model lists the laid out
    garments first; one more is usually something around them). Too few stay as they are: none is invented."""
    return garments[:EXPECTED_GARMENTS] if EXPECTED_GARMENTS else garments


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
    answers = 0  # the demo's count is strict on the first answer only

    def check(result: LlmAnalysis) -> None:
        nonlocal answers
        answers += 1
        check_analysis(result, request, first_try=answers == 1)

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
                ],
            )
        ),
        output=LlmAnalysis,
        effort=EFFORT,
        images=[*front, *back, *scan],
        # Time is kept for the second look at a stain: a slow answer must not skip it.
        deadline_s=DEADLINE_S - stain_check.MIN_S - (time.monotonic() - started),
        check=check,
    )
    garments = laid_out(analysis.garments)
    detected = [to_detected(g, back_seen=bool(back), lang=request.lang) for g in garments]
    # Each stain, and each sure mark of the phone's detector, is looked at again before the user hears it. The
    # detector's marks never go into the analysis prompt: a suggested stain is too easily "seen".
    detected = stain_check.check_stains(detected, request, front, back, deadline=started + DEADLINE_S)
    numbers = known_numbers([g.seen_as for g in garments], request.seen)
    return Inventory(items=assign_ids(detected, numbers), frame_issues=analysis.frame_issues)
