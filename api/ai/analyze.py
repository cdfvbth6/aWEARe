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
from ai.stylist import BOTTOMS, TOPS, WARM_LAYERS
from models import AnalyzeRequest, Category, ErrorCode, Inventory, assign_ids

# Stain detection is the hard part; tune with eval.py against latency [PROVISIONAL].
EFFORT = "medium"
# The demo lays out exactly this many garments per photo (two photos, 2 + 2): an answer with another count is asked
# again once, so the model never invents a garment or misses one. 0 turns it off. [PROVISIONAL] for the pitch.
EXPECTED_GARMENTS = int(os.getenv("EXPECTED_GARMENTS", "2"))
# And the pitch shows one top and one bottom in each photo: the model is told so, and an answer of another kind is
# asked again once, like another count. DEMO_LAYOUT=0 turns it off. [PROVISIONAL] for the pitch.
DEMO_LAYOUT = os.getenv("DEMO_LAYOUT", "1") != "0"
LAYOUT_TOPS = TOPS | WARM_LAYERS | {Category.VEST}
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
    if DEMO_LAYOUT:
        return (
            "Exactly 2 garments are laid out: one top (a t-shirt, shirt, sweater, hoodie, cardigan or jacket) and one"
            " bottom (trousers, jeans, shorts, a skirt or leggings). List exactly these 2, nothing else in the frames."
        )
    return (
        f"Exactly {EXPECTED_GARMENTS} garments are laid out: list exactly {EXPECTED_GARMENTS}."
        if EXPECTED_GARMENTS
        else ""
    )


def check_analysis(result: LlmAnalysis, request: AnalyzeRequest, first_try: bool = True) -> None:
    """The answer's rules: the request's language, and the demo's garments (one top and one bottom, or a count).
    The demo's layout is asked for again only once: a second answer is kept (`demo_layout`), never refused, so a
    photo is not filmed again and again for a garment too many."""
    require_language(request.lang, analysis_texts(result))
    kinds = [g.category for g in result.garments]
    if DEMO_LAYOUT:
        tops, bottoms = sum(k in LAYOUT_TOPS for k in kinds), sum(k in BOTTOMS for k in kinds)
        if first_try and (len(kinds), tops, bottoms) != (2, 1, 1):
            raise InvalidOutput
    elif EXPECTED_GARMENTS and len(kinds) != EXPECTED_GARMENTS:
        raise InvalidOutput


def demo_layout(garments: list) -> list:
    """With the pitch's layout, a second answer with more than a top and a bottom keeps the first of each it listed
    (the model lists the laid out garments first; a third is usually something around them)."""
    if not DEMO_LAYOUT or len(garments) <= 2:
        return garments
    top = next((g for g in garments if g.category in LAYOUT_TOPS), None)
    bottom = next((g for g in garments if g.category in BOTTOMS), None)
    return [top, bottom] if top and bottom else garments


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
    tries: list[int] = []  # the demo's layout is strict on the first answer only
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
        check=lambda result: check_analysis(result, request, first_try=not tries.append(0) and len(tries) == 1),
    )
    garments = demo_layout(analysis.garments)
    detected = [to_detected(g, back_seen=bool(back), lang=request.lang) for g in garments]
    # Each stain, and each sure mark of the phone's detector, is looked at again before the user hears it. The
    # detector's marks never go into the analysis prompt: a suggested stain is too easily "seen".
    detected = stain_check.check_stains(detected, request, front, back, deadline=started + DEADLINE_S)
    numbers = known_numbers([g.seen_as for g in garments], request.seen)
    return Inventory(items=assign_ids(detected, numbers), frame_issues=analysis.frame_issues)
