"""The second look at a stain, before the user hears it.

Every stain the analysis reports, and every garment a sure mark of the phone's detector points at, is looked at
again on its own: zoomed in on that garment's part of the frames, with a neutral question that names what is often
mistaken for a stain (print, fold or shadow, glare, texture, lint). Only a stain seen again stays. Why: a vision
model answers "yes" too easily when asked whether something is there (POPE, Li et al. 2023), follows what the
prompt suggests when the picture is unclear, and sees small details better in a crop (ViCrop, Zhang et al. 2025);
an independent check of each claim cuts hallucinations (Chain-of-Verification, Dhuliawala et al. 2023; Woodpecker,
Yin et al. 2023). A look that fails, or has no time left, keeps what the analysis said; a mark then stays nothing.
"""

import base64
import io
import time
from concurrent.futures import ThreadPoolExecutor

from PIL import Image as Picture

from ai import prompts
from ai.llm import AiError, Image, complete
from ai.schemas import FALLBACK_TIP, LlmStainCheck, StainVerdict, marked
from models import AnalyzeRequest, DetectedGarment, Stain, StainLevel, StainSide, Zone

EFFORT = "low"
# The analysis leaves MIN_S of its deadline for the second look (about 2 to 3 s), which waits at most MAX_S.
# [PROVISIONAL]
MIN_S = 3.0
MAX_S = 8.0
# Frames of a side looked at again: two, a moment apart, so glare that moves shows as glare.
FRAMES = 2
# The crop: the garment's column of the 3 by 3 grid, and this share of a column more on each side.
MARGIN = 0.25
JPEG_QUALITY = 90
# Where a mark of the phone's detector lies on the garment, by the row of its zone.
PART = {0: "its upper part", 1: "its middle", 2: "its lower part"}


def column(zone: Zone) -> int:
    return 0 if zone.value.endswith("left") else 2 if zone.value.endswith("right") else 1


def row(zone: Zone) -> int:
    return 0 if zone.value.startswith("top") else 2 if zone.value.startswith("bottom") else 1


def crop(image: Image, zone: Zone) -> Image:
    """The garment's column of the frame with a margin, as a JPEG, so the model sees its details bigger. The whole
    frame when it cannot be read as a picture."""
    media_type, data = image
    try:
        with Picture.open(io.BytesIO(base64.b64decode(data))) as picture:
            width, height = picture.size
            c = column(zone)
            box = (max(0, round((c - MARGIN) * width / 3)), 0, min(width, round((c + 1 + MARGIN) * width / 3)), height)
            out = io.BytesIO()
            picture.convert("RGB").crop(box).save(out, "JPEG", quality=JPEG_QUALITY)
    except (OSError, ValueError):  # not a picture Pillow can read: the model gets the frame as it came
        return media_type, data
    return "image/jpeg", base64.b64encode(out.getvalue()).decode()


def look_again(garment: DetectedGarment, where: str, frames: list[Image], request: AnalyzeRequest, wait_s: float):
    """What the second look sees at `where` on `garment`, or None when it could not answer in time."""
    try:
        answer = complete(
            system=prompts.load("stain_check", request.lang),
            prompt=f"The garment: {garment.color} {garment.category.value}. The spot: {where}.",
            output=LlmStainCheck,
            effort=EFFORT,
            images=[crop(frame, garment.zone) for frame in frames],
            deadline_s=wait_s,
            retry=False,
        )
    except AiError:
        return None
    return answer.verdict


def check_stains(
    garments: list[DetectedGarment], request: AnalyzeRequest, front: list[Image], back: list[Image], deadline: float
) -> list[DetectedGarment]:
    """The analysis' garments with each stain looked at again. `deadline`: time.monotonic() by which to answer."""
    marks = marked(garments, request.stain_marks, back_seen=bool(back))
    looks: dict[int, tuple[StainSide, str]] = {
        i: (g.stain.side or StainSide.FRONT, g.stain.location or "anywhere on it")
        for i, g in enumerate(garments)
        if g.stain.level != StainLevel.NONE
    }
    looks |= {i: (mark.side, PART[row(mark.zone)]) for i, mark in marks.items()}
    wait_s = min(MAX_S, deadline - time.monotonic())
    if not looks or wait_s < MIN_S:
        return garments
    frames = {StainSide.FRONT: front[:FRAMES], StainSide.BACK: back[:FRAMES]}
    with ThreadPoolExecutor(max_workers=len(looks)) as pool:
        verdicts = dict(
            zip(
                looks,
                pool.map(lambda i: look_again(garments[i], looks[i][1], frames[looks[i][0]], request, wait_s), looks),
            )
        )
    result = list(garments)
    for i, verdict in verdicts.items():
        if i in marks:  # the model saw no stain here: only one seen on the second look is said, as possible
            if verdict == StainVerdict.STAIN:
                stain = Stain(level=StainLevel.POSSIBLE, side=marks[i].side)
                result[i] = garments[i].model_copy(update={"stain": stain, "cleaning_tip": FALLBACK_TIP[request.lang]})
        elif verdict not in (StainVerdict.STAIN, StainVerdict.NOT_IN_VIEW, None):  # a look-alike, not a stain
            result[i] = garments[i].model_copy(update={"stain": Stain(level=StainLevel.NONE), "cleaning_tip": None})
    return result
