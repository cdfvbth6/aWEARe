"""What the model is asked to return, and how its answer becomes contract types.

The model reports a raw stain score; only this module turns it into the StainLevel the rest of the app sees.
"""

import json
import re

from pydantic import BaseModel, Field

from ai.llm import InvalidOutput
from models import (
    DetectedGarment,
    FrameIssue,
    GarmentBase,
    GarmentCare,
    Lang,
    SeenGarment,
    Stain,
    StainLevel,
    StainSide,
    Wear,
)

# Raw score → spoken level. The only definition of these thresholds [PROVISIONAL]: tune them with eval.py.
STAIN_POSSIBLE_FROM = 0.35
STAIN_LIKELY_FROM = 0.7


class LlmGarment(GarmentBase):
    wear: list[Wear]  # required from the model, optional in the contract
    stain_score: float = Field(description="0 = no stain seen … 1 = surely a stain")
    stain_side: StainSide | None = None
    stain_location: str | None = None
    stain_kind: str | None = None
    seen_as: int | None = Field(default=None, description="the number of a garment named before; null when new")


class LlmAnalysis(BaseModel):
    garments: list[LlmGarment]
    frame_issues: list[FrameIssue]


class LlmCare(BaseModel):
    garments: list[GarmentCare]


class LlmProposal(BaseModel):
    outfit: list[str] = Field(description="garment ids from the list")
    rationale: str


def seen_line(seen: list[SeenGarment]) -> str:
    """The garments named to the user so far, for the model to match (live view and analysis)."""
    named = [g.model_dump(mode="json", exclude_none=True) for g in seen]
    return f"Garments already named to the user, by number: {json.dumps(named, ensure_ascii=False)}." if seen else ""


def known_numbers(claimed: list[int | None], seen: list[SeenGarment]) -> list[int | None]:
    """The model's `seen_as`, kept only for a number the web sent and only once: any other garment is new."""
    known = {g.number for g in seen}
    used: set[int] = set()
    numbers: list[int | None] = []
    for number in claimed:
        keep = number if number in known and number not in used else None
        if keep:
            used.add(keep)
        numbers.append(keep)
    return numbers


def stain_level(score: float) -> StainLevel:
    if score >= STAIN_LIKELY_FROM:
        return StainLevel.LIKELY
    if score >= STAIN_POSSIBLE_FROM:
        return StainLevel.POSSIBLE
    return StainLevel.NONE


def to_detected(garment: LlmGarment, back_seen: bool) -> DetectedGarment:
    """`back_seen`: the back was sent too. Without it no stain can be on the back, whatever the model says."""
    level = stain_level(garment.stain_score)
    stained = level != StainLevel.NONE
    side = garment.stain_side if back_seen and garment.stain_side else StainSide.FRONT
    return DetectedGarment(
        **garment.model_dump(
            exclude={"stain_score", "stain_side", "stain_location", "stain_kind", "cleaning_tip", "seen_as"}
        ),
        stain=Stain(
            level=level,
            side=side if stained else None,
            location=garment.stain_location if stained else None,
            kind=garment.stain_kind if stained else None,
        ),
        cleaning_tip=garment.cleaning_tip if stained else None,
    )


_LATIN = re.compile(r"[A-Za-z]")


def require_language(lang: Lang, texts: list[str | None]) -> None:
    """Greek TTS reads Latin words badly, so a Greek answer with Latin letters is retried."""
    if lang == "el" and any(text and _LATIN.search(text) for text in texts):
        raise InvalidOutput


def analysis_texts(analysis: LlmAnalysis) -> list[str | None]:
    return [
        text
        for g in analysis.garments
        for text in (g.name, g.color, g.tactile_cue, g.stain_location, g.stain_kind, g.cleaning_tip)
    ]
