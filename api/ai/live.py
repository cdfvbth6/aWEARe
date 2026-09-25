"""POST /api/live without MOCK: one small frame of the live video → LiveView, fast."""

from ai import prompts
from ai.analyze import decode_image
from ai.llm import LIVE_MODEL, complete
from models import LiveRequest, LiveView

# A view that comes late is useless, and the web client asks again with a new frame a few seconds later:
# answer fast or fail, never retry.
DEADLINE_S = 6.0


def look(request: LiveRequest) -> LiveView:
    return complete(
        system=prompts.load("live", "en"),  # the answer has no free text, so the language does not matter
        prompt="Count the garments and check the framing.",
        output=LiveView,
        effort=None,
        model=LIVE_MODEL,
        images=[decode_image(request.image_b64)],
        deadline_s=DEADLINE_S,
        retry=False,
    )
