"""Today's weather for a place the user named, from Open-Meteo (no API key).

Two calls: geocoding (the spoken place → coordinates and its name in the user's language) and the forecast
for the rest of the day. Everything is best effort inside `budget_s`: any failure returns None and the
recommendation goes on without weather. The place is never logged.
"""

import time
from collections.abc import Callable
from statistics import mean

import httpx

from models import Lang, Weather

GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search"
FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
# Both calls together; the recommendation must still fit in the web client's 30 s.
BUDGET_S = 3.0
EVENING_HOURS = range(19, 23)

# Words people put around a place name: "θα είμαι στη Θεσσαλονίκη", "in Athens".
_FILLER = {
    "θα", "ειμαι", "είμαι", "είμαστε", "ειμαστε", "στη", "στην", "στο", "στον", "στα", "στις", "στους", "σε",
    "i", "will", "be", "i'll", "im", "i'm", "in", "at", "the",
}

Get = Callable[[str, dict, float], dict]


def _get(url: str, params: dict, timeout: float) -> dict:
    response = httpx.get(url, params=params, timeout=timeout)
    response.raise_for_status()
    return response.json()


def place_name(spoken: str) -> str:
    """The place without the words around it: "θα είμαι στη Θεσσαλονίκη." → "Θεσσαλονίκη"."""
    words = spoken.strip().rstrip(".!?").split()
    while words and words[0].lower() in _FILLER:
        words.pop(0)
    return " ".join(words)


def forecast(spoken_place: str, lang: Lang, get: Get = _get, budget_s: float = BUDGET_S) -> Weather | None:
    deadline = time.monotonic() + budget_s
    name = place_name(spoken_place)
    if not name:
        return None
    try:
        found = get(GEOCODING_URL, {"name": name, "count": 1, "language": lang, "format": "json"}, budget_s)
        places = found.get("results") or []
        if not places:
            return None
        place = places[0]
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            return None
        data = get(
            FORECAST_URL,
            {
                "latitude": place["latitude"],
                "longitude": place["longitude"],
                "current": "temperature_2m",
                "hourly": "temperature_2m,precipitation_probability",
                "timezone": "auto",
                "forecast_days": 1,
            },
            remaining,
        )
        return _today(place["name"], data)
    except (httpx.HTTPError, KeyError, TypeError, ValueError):
        return None


def _today(place: str, data: dict) -> Weather | None:
    """The rest of today from Open-Meteo's hourly forecast; times are local to the place."""
    now_c = data["current"]["temperature_2m"]
    this_hour = data["current"]["time"][:13]  # "2026-09-25T14"
    hourly = data["hourly"]
    ahead = [
        (int(t[11:13]), temp, rain)
        for t, temp, rain in zip(hourly["time"], hourly["temperature_2m"], hourly["precipitation_probability"])
        if t[:13] >= this_hour and temp is not None
    ]
    if not ahead:
        return None
    temps = [temp for _, temp, _ in ahead] + [now_c]
    evening = [temp for hour, temp, _ in ahead if hour in EVENING_HOURS]
    rain = [r for _, _, r in ahead if r is not None]
    return Weather(
        place=place,
        now_c=round(now_c),
        min_c=round(min(temps)),
        max_c=round(max(temps)),
        evening_c=round(mean(evening) if evening else now_c),
        rain_prob=max(rain, default=0),
    )
