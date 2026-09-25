"""POST /api/stain without MOCK: one close-up with a numbered grid → the stain's cell, kind and tip."""

from ai import prompts
from ai.analyze import decode_image
from ai.llm import complete
from ai.schemas import require_language
from models import STAIN_GRID, StainRequest, StainSpot

# Finding a faint stain is the hard part, as in analyze, but the user is holding the phone still and
# waiting. [PROVISIONAL] tune against latency on the demo phone.
EFFORT = "low"


def locate_stain(request: StainRequest) -> StainSpot:
    garment = request.garment
    seen = ", ".join(filter(None, [garment.stain.location, garment.stain.kind])) or "no details"
    return complete(
        system=prompts.load("stain", request.lang, grid=STAIN_GRID, cells=STAIN_GRID * STAIN_GRID),
        prompt=(
            f"The garment: {garment.category.value}, {garment.color}. "
            f"The earlier photo showed a {garment.stain.level.value} stain ({seen}). Find it on this close-up."
        ),
        output=StainSpot,
        effort=EFFORT,
        images=[decode_image(request.image_b64)],
        check=lambda spot: require_language(request.lang, [spot.kind, spot.cleaning_tip]),
    )
