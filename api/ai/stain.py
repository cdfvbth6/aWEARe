"""POST /api/stain: one close-up with a numbered grid → the stain's cell, kind and tip."""

from ai import prompts
from ai.analyze import decode_image
from ai.llm import complete
from ai.schemas import require_language
from models import STAIN_GRID, StainRequest, StainSide, StainSpot

# Finding a faint stain is the hard part, as in analyze, but the user is holding the phone still and
# waiting. [PROVISIONAL] tune against latency on the demo phone.
EFFORT = "low"
# Where the model should look: a stain on the back means the user has turned the garment over for the close-up.
SIDE = {StainSide.FRONT: "front", StainSide.BACK: "back (the garment is turned over now)"}


def locate_stain(request: StainRequest) -> StainSpot:
    garment = request.garment
    seen = ", ".join(filter(None, [garment.stain.location, garment.stain.kind])) or "no details"
    side = SIDE[garment.stain.side or StainSide.FRONT]
    return complete(
        system=prompts.load("stain", request.lang, grid=STAIN_GRID, cells=STAIN_GRID * STAIN_GRID),
        prompt=(
            f"The garment: {garment.category.value}, {garment.color}. "
            f"The earlier photos pointed at a stain on its {side} ({seen}); they can be wrong. "
            "Give its cell if you see it on this close-up, small or faint ones too."
        ),
        output=StainSpot,
        effort=EFFORT,
        images=[decode_image(request.image_b64)],
        check=lambda spot: require_language(request.lang, [spot.kind, spot.cleaning_tip]),
    )
