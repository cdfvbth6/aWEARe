"""POST /api/live without MOCK: one small frame of the live video → LiveView, fast."""

from ai import prompts
from ai.analyze import decode_image
from ai.llm import LIVE_MODEL, complete
from ai.schemas import known_numbers, seen_line
from models import LiveRequest, LiveView, SeenGarment

# A view that comes late is useless, and the web client asks again with a new frame a few seconds later:
# answer fast or fail, never retry.
DEADLINE_S = 6.0


def remember(view: LiveView, seen: list[SeenGarment]) -> LiveView:
    """`seen_as` only for a number the web sent, and once: any other garment is a new one."""
    numbers = known_numbers([g.seen_as for g in view.garments], seen)
    garments = [g.model_copy(update={"seen_as": n}) for g, n in zip(view.garments, numbers, strict=True)]
    return view.model_copy(update={"garments": garments})


def look(request: LiveRequest) -> LiveView:
    view = complete(
        system=prompts.load("live", request.lang),
        prompt=" ".join(filter(None, [seen_line(request.seen), "Name the garments and check the framing."])),
        output=LiveView,
        effort=None,
        model=LIVE_MODEL,
        images=[decode_image(request.image_b64)],
        deadline_s=DEADLINE_S,
        retry=False,
    )
    return remember(view, request.seen)
