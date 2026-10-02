"""POST /api/recommend: the model proposes, the stylist rules decide."""

import time
from concurrent.futures import Future, ThreadPoolExecutor
from concurrent.futures import TimeoutError as NotYet

from ai import prompts
from ai.llm import DEADLINE_S, AiError, complete
from ai.schemas import LlmProposal, require_language
from ai.stylist import day_rules, enforce, read_occasion, rules_outfit
from models import Recommendation, RecommendRequest, Weather
from services.weather import forecast

EFFORT = "low"  # a short choice over a short list; the user is waiting [PROVISIONAL]
# The weather (Open-Meteo, often 3 to 4 s a call) is looked up while the model is asked: the model waits for it this
# long at most, and the day's rules (a layer, an umbrella) always get it. [PROVISIONAL]
WEATHER_WAIT_S = 2.0


def weather_line(weather: Weather) -> str:
    return (
        f"Weather today{f' in {weather.place}' if weather.place else ''}: now {weather.now_c} °C, low {weather.min_c} °C,"
        f" high {weather.max_c} °C,"
        f" evening {weather.evening_c} °C, chance of rain {weather.rain_prob} %."
    )


def _when_ready(pending: Future | None, wait_s: float) -> Weather | None:
    if pending is None:
        return None
    try:
        return pending.result(timeout=max(0.0, wait_s))
    except NotYet:
        return None


def recommend_outfit(request: RecommendRequest) -> Recommendation:
    started = time.monotonic()
    with ThreadPoolExecutor(max_workers=1) as pool:
        pending = pool.submit(forecast, request.place, request.lang)  # the place said; none without one
        weather = _when_ready(pending, WEATHER_WAIT_S)
        result = _outfit(request, weather, started)
        # The day's rules need the weather even when the model could not wait for it (forecast keeps its own budget).
        weather = weather or _when_ready(pending, DEADLINE_S - (time.monotonic() - started))
    return day_rules(result, request.inventory, weather, request.lang, read_occasion(request.occasion))


def _outfit(request: RecommendRequest, weather: Weather | None, started: float) -> Recommendation:
    occasion = read_occasion(request.occasion)
    garments = request.inventory.model_dump_json(include={"items"}, exclude_none=True)
    lines = [f"Occasion: {request.occasion}", *([weather_line(weather)] if weather else []), f"Garments: {garments}"]
    try:
        proposal = complete(
            system=prompts.load("recommend", request.lang, min_formality=occasion.low, max_formality=occasion.high),
            prompt="\n".join(lines),
            output=LlmProposal,
            effort=EFFORT,
            check=lambda result: require_language(request.lang, [result.rationale]),
            deadline_s=DEADLINE_S - (time.monotonic() - started),
        )
        result = enforce(request.inventory, proposal.outfit, proposal.rationale, request.lang, occasion)
    except AiError:
        # Unlike analysis, a recommendation can always be made from rules alone.
        result = rules_outfit(request.inventory, request.lang, occasion)
    if not result.outfit:
        result = rules_outfit(request.inventory, request.lang, occasion)
    return result
