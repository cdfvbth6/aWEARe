"""POST /api/analyze without MOCK: one photo → Inventory."""

import base64
import binascii

from ai import prompts
from ai.llm import AiError, Image, complete
from ai.schemas import LlmAnalysis, analysis_texts, require_language, to_detected
from models import AnalyzeRequest, ErrorCode, Inventory, assign_ids

# Stain detection is the hard part; tune with eval.py against latency [PROVISIONAL].
EFFORT = "medium"
_SIGNATURES = {b"\xff\xd8\xff": "image/jpeg", b"\x89PNG": "image/png"}


def decode_image(image_b64: str) -> Image:
    """The camera sends one JPEG as base64 without a data: prefix (web/src/camera/CLAUDE.md)."""
    try:
        head = base64.b64decode(image_b64, validate=True)[:4]
    except (binascii.Error, ValueError) as error:
        raise AiError(ErrorCode.BAD_IMAGE) from error
    for signature, media_type in _SIGNATURES.items():
        if head.startswith(signature):
            return media_type, image_b64
    raise AiError(ErrorCode.BAD_IMAGE)


def analyze_photo(request: AnalyzeRequest) -> Inventory:
    analysis = complete(
        system=prompts.load("analyze", request.lang),
        prompt="List the garments in this photo.",
        output=LlmAnalysis,
        effort=EFFORT,
        image=decode_image(request.image_b64),
        check=lambda result: require_language(request.lang, analysis_texts(result)),
    )
    detected = [to_detected(g) for g in analysis.garments]
    return Inventory(items=assign_ids(detected), frame_issues=analysis.frame_issues)
