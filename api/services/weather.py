"""Today's weather for a place the user named, or Athens, from Open-Meteo (no API key).

Geocoding (the spoken place → coordinates and its name in the user's language, trying a few forms of what was
said) and the forecast for the rest of the day. Everything is best effort inside `budget_s`: any failure returns None and the
recommendation goes on without weather. The place is never logged.
"""

import time
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from statistics import mean

import httpx

from models import Lang, Weather

GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search"
FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
# All calls together; the recommendation must still fit in the web client's 30 s. Open-Meteo can take 3 to 4 s
# per call, so 3 s for both was never enough. [PROVISIONAL]
BUDGET_S = 8.0
# One call never takes the whole budget, so a slow geocoder still leaves time for the forecast.
CALL_S = 5.0
# Names tried with the geocoder, all at once: the place as said, then its words, then genitives made nominative.
MAX_TRIES = 3
EVENING_HOURS = range(19, 23)
# When the user names no place, or one that is not found: Athens, said by its name, at the owner's request.
# [PROVISIONAL] for the demo.
ATHENS = {"latitude": 37.9838, "longitude": 23.7275}
ATHENS_NAME: dict[Lang, str] = {"el": "Αθήνα", "en": "Athens"}

# Words people put around a place name: "θα είμαι στη Θεσσαλονίκη σήμερα", "στο κέντρο της Αθήνας", "in Athens".
_FILLER = {
    "θα", "ειμαι", "είμαι", "είμαστε", "ειμαστε", "στη", "στην", "στο", "στον", "στα", "στις", "στους", "σε",
    "η", "ο", "το", "τη", "την", "της", "του", "σήμερα", "σημερα", "αύριο", "αυριο", "απόψε", "αποψε",
    "κέντρο", "κεντρο", "πόλη", "πολη", "πόλης", "πολης",
    "πάω", "παω", "πηγαίνω", "πηγαινω", "πάμε", "παμε", "προς", "για", "κοντά", "κοντα", "μάλλον", "μαλλον",
    "i", "will", "be", "i'll", "im", "i'm", "in", "at", "the", "of", "today", "tomorrow", "tonight",
    "center", "centre", "downtown", "city", "town",
    # "I'm going to Athens": without these, "going" and "to" were looked up and "Athens" never was.
    "to", "going", "go", "gonna", "headed", "heading", "visiting", "visit", "we", "we're", "we'll", "am", "are",
    "near", "around", "for", "a", "an", "my", "maybe", "probably", "staying", "stay", "trip", "travelling",
    "traveling", "work", "working",
}
# Genitive endings people say after "κέντρο της", "Ηράκλειο Κρήτης": the geocoder knows the nominative.
_GENITIVES = (("ας", "α"), ("ης", "η"), ("ου", "ο"))

Get = Callable[[str, dict, float], dict]


def _get(url: str, params: dict, timeout: float) -> dict:
    response = httpx.get(url, params=params, timeout=timeout)
    response.raise_for_status()
    return response.json()


def place_name(spoken: str) -> str:
    """The place without the words around it: "θα είμαι στη Θεσσαλονίκη σήμερα." → "Θεσσαλονίκη"."""
    words = (word.strip(".,!?;:«»\"'") for word in spoken.split())
    return " ".join(word for word in words if word and word.lower() not in _FILLER)


def _nominative(word: str) -> str:
    for genitive, nominative in _GENITIVES:
        if len(word) > 4 and word.endswith(genitive):
            return word[: -len(genitive)] + nominative
    return word


def candidates(spoken: str) -> list[str]:
    """Names to try in order: "Ηράκλειο Κρήτης" → the whole, "Ηράκλειο", "Κρήτης", "Κρήτη"."""
    name = place_name(spoken)
    words = name.split()
    tries = [name, *(words if len(words) > 1 else []), *(_nominative(word) for word in words)]
    return [n for n in dict.fromkeys(tries) if n]


def forecast(spoken_place: str | None, lang: Lang, get: Get = _get, budget_s: float = BUDGET_S) -> Weather | None:
    """Today's weather where the user said, or Athens's (named) when they said nothing or the place is not found.
    None only when Open-Meteo fails."""
    deadline = time.monotonic() + budget_s
    names = candidates(spoken_place)[:MAX_TRIES] if spoken_place else []

    def lookup(name: str) -> dict | None:
        found = get(GEOCODING_URL, {"name": name, "count": 1, "language": lang, "format": "json"}, CALL_S)
        return (found.get("results") or [None])[0]

    try:
        place = None
        if names:
            # All names at once, since each call can take seconds; the first name in order that is found wins.
            with ThreadPoolExecutor(max_workers=len(names)) as pool:
                place = next((p for p in pool.map(lookup, names) if p), None)
        place = place or {**ATHENS, "name": ATHENS_NAME[lang]}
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
            min(remaining, CALL_S),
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
