"""POST /api/analyze without MOCK: frames of one short video → Inventory."""

import base64
import binascii

from ai import prompts
from ai.llm import AiError, Image, complete
from ai.schemas import LlmAnalysis, analysis_texts, known_numbers, require_language, seen_line, to_detected
from models import AnalyzeRequest, ErrorCode, Inventory, assign_ids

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


def analyze_frames(request: AnalyzeRequest) -> Inventory:
    front = [decode_image(frame) for frame in request.images_b64]  # every frame, before the model is called
    back = [decode_image(frame) for frame in request.back_images_b64]
    scan = [decode_image(frame) for frame in request.scan_images_b64]
    frames = f"Frames 1 to {len(front)}: the front of the clothes."
    if back:
        frames += f" Frames {len(front) + 1} to {len(front) + len(back)}: the same clothes turned over where they lay."
    if scan:
        first = len(front) + len(back) + 1
        frames += f" Frames {first} to {first + len(scan) - 1}: small scan frames, taken while the phone moved."
    analysis = complete(
        system=prompts.load("analyze", request.lang),
        prompt=" ".join(filter(None, [frames, seen_line(request.seen), "List the garments."])),
        output=LlmAnalysis,
        effort=EFFORT,
        images=[*front, *back, *scan],
        check=lambda result: require_language(request.lang, analysis_texts(result)),
    )
    detected = [to_detected(g, back_seen=bool(back), lang=request.lang) for g in analysis.garments]
    numbers = known_numbers([g.seen_as for g in analysis.garments], request.seen)
    return Inventory(items=assign_ids(detected, numbers), frame_issues=analysis.frame_issues)
