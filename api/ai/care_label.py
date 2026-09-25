"""POST /api/care-label without MOCK: close-up frames of a care label → symbols and wash temperature."""

from ai import prompts
from ai.analyze import decode_image
from ai.llm import complete
from models import CareLabel, CareLabelRequest

EFFORT = "medium"  # small printed symbols; tune with real labels [PROVISIONAL]


def read_care_label(request: CareLabelRequest) -> CareLabel:
    images = [decode_image(frame) for frame in request.images_b64]  # every frame, before the model is called
    return complete(
        system=prompts.load("care_label", request.lang),
        prompt=f"Read the care label in these {len(images)} frames.",
        output=CareLabel,
        effort=EFFORT,
        images=images,
    )
