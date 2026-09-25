"""POST /api/recommend without MOCK: the model proposes, the stylist rules decide."""

import time

from ai import prompts
from ai.llm import DEADLINE_S, AiError, complete
from ai.schemas import LlmProposal, require_language
from ai.stylist import enforce, formality_range, rules_outfit, weather_rules
from models import Recommendation, RecommendRequest, Weather
from services.weather import forecast

EFFORT = "low"  # a short choice over a short list; the user is waiting [PROVISIONAL]


def weather_line(weather: Weather) -> str:
    return (
        f"Weather today in {weather.place}: now {weather.now_c} °C, low {weather.min_c} °C, high {weather.max_c} °C,"
        f" evening {weather.evening_c} °C, chance of rain {weather.rain_prob} %."
    )


def recommend_outfit(request: RecommendRequest) -> Recommendation:
    started = time.monotonic()
    weather = forecast(request.place, request.lang) if request.place else None
    allowed = formality_range(request.occasion)
    garments = request.inventory.model_dump_json(include={"items"}, exclude_none=True)
    lines = [f"Occasion: {request.occasion}", *([weather_line(weather)] if weather else []), f"Garments: {garments}"]
    try:
        proposal = complete(
            system=prompts.load("recommend", request.lang, min_formality=allowed[0], max_formality=allowed[1]),
            prompt="\n".join(lines),
            output=LlmProposal,
            effort=EFFORT,
            check=lambda result: require_language(request.lang, [result.rationale]),
            deadline_s=DEADLINE_S - (time.monotonic() - started),  # the weather already used part of it
        )
        result = enforce(request.inventory, proposal.outfit, proposal.rationale, request.lang, allowed)
    except AiError:
        # Unlike analysis, a recommendation can always be made from rules alone.
        result = rules_outfit(request.inventory, request.lang, allowed)
    if not result.outfit:
        result = rules_outfit(request.inventory, request.lang, allowed)
    return weather_rules(result, request.inventory, weather, request.lang, allowed)
