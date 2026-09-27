"""What the model is asked to return, and how its answer becomes contract types.

The model reports a raw stain score; only this module turns it into the StainLevel the rest of the app sees.
"""

import json
import re
from enum import StrEnum

from pydantic import BaseModel, ConfigDict, Field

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
    StainMark,
    StainSide,
    Wear,
)

# Raw score → spoken level. The only definition of these thresholds [PROVISIONAL]: tune them with eval.py. In the
# first accuracy run (ml/eval_scenes) every stain seen scored 0.6 or more and every clean garment but one 0, so
# "possible" from 0.5 loses none of them, and a hesitant score below it is no longer said as a stain.
STAIN_POSSIBLE_FROM = 0.4  # 0.5 missed faint real stains in the owner's test
STAIN_LIKELY_FROM = 0.7
# A mark of our on-device stain detector this sure, on the one garment lying in that zone which the model judged
# unstained, sends that garment to the second look (ai/stain_check.py); only if it sees a stain there does it become
# a possible stain. The detector alone never makes a stain. [PROVISIONAL] tune with eval_stain on our own photos.
STAIN_MARK_SURE_FROM = 0.8
# Said for a stain the model gave no tip for (8 in 11 in the first stain eval): right for any stain on any fabric.
FALLBACK_TIP: dict[Lang, str] = {
    "el": "Πριν το πλύσιμο, ταμπόναρε απαλά τον λεκέ με ένα πανί και κρύο νερό, χωρίς να τον τρίψεις.",
    "en": "Before washing, dab the stain gently with a cloth and cold water, without rubbing it.",
}


def _cues_first(schema: dict) -> None:
    """Gemini writes the fields in the schema's order: the cues come first, so the category builds on them."""
    schema["properties"] = {"cues": schema["properties"]["cues"], **schema["properties"]}


class LlmGarment(GarmentBase):
    model_config = ConfigDict(json_schema_extra=_cues_first)

    cues: list[str] = Field(
        description="the visible features that tell what the garment is, before the category: hood, front zip, "
        "shirt collar, lapels, ribbed knit, denim twill, fly, where the legs end. English, never spoken"
    )
    # Required here, so the model always answers it; the contract keeps it optional.
    cleaning_tip: str = Field(description="one sentence when stain_score is above 0; empty otherwise")
    wear: list[Wear]  # required from the model, optional in the contract
    from_left: int = Field(ge=1, description="1 for the garment furthest to the left, 2 for the next, and so on")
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


def to_detected(garment: LlmGarment, back_seen: bool, lang: Lang) -> DetectedGarment:
    """`back_seen`: the back was sent too. Without it no stain can be on the back, whatever the model says. A
    stain always has a tip: the model's, or FALLBACK_TIP."""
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
        cleaning_tip=(garment.cleaning_tip.strip() or FALLBACK_TIP[lang]) if stained else None,
    )


def marked(garments: list[DetectedGarment], marks: list[StainMark], back_seen: bool) -> dict[int, StainMark]:
    """The garments a sure mark of the phone's detector points at, by index: the only garment in the mark's zone,
    judged unstained by the model. They get the second look; a zone with two garments is left alone."""
    found: dict[int, StainMark] = {}
    for mark in marks:
        if mark.score < STAIN_MARK_SURE_FROM or (mark.side == StainSide.BACK and not back_seen):
            continue
        here = [i for i, g in enumerate(garments) if g.zone == mark.zone]
        if len(here) == 1 and garments[here[0]].stain.level == StainLevel.NONE:
            found.setdefault(here[0], mark)
    return found


class StainVerdict(StrEnum):
    """What the second look sees at the spot: a stain, or one of the things that are mistaken for one."""

    NOTHING = "nothing"
    PRINT = "print"
    FOLD_OR_SHADOW = "fold_or_shadow"
    GLARE = "glare"
    STAIN = "stain"
    TEXTURE = "texture"
    LINT = "lint"
    DAMAGE = "damage"
    NOT_IN_VIEW = "not_in_view"


class LlmStainCheck(BaseModel):
    seen: str = Field(description="what is at that spot, in a few English words, before the verdict; never spoken")
    verdict: StainVerdict


_LATIN = re.compile(r"[A-Za-z]")


def require_language(lang: Lang, texts: list[str | None]) -> None:
    """Greek TTS reads Latin words badly, so a Greek answer with Latin letters is retried."""
    if lang == "el" and any(text and _LATIN.search(text) for text in texts):
        raise InvalidOutput


def analysis_texts(analysis: LlmAnalysis) -> list[str | None]:
    return [
        text
        for g in analysis.garments
        for text in (g.name, g.color, g.tactile_cue, g.damage, g.stain_location, g.stain_kind, g.cleaning_tip)
    ]
