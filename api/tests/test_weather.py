"""The weather service with a fake HTTP get: no network."""

import httpx
import pytest

from services.weather import FORECAST_URL, GEOCODING_URL, candidates, forecast, place_name

ATHENS = {"results": [{"name": "Αθήνα", "latitude": 37.98, "longitude": 23.73}]}


def hourly(now_hour: int, temps: dict[int, float], rain: dict[int, int] | None = None) -> dict:
    hours = range(24)
    return {
        "current": {"time": f"2026-09-25T{now_hour:02d}:15", "temperature_2m": temps.get(now_hour, 20.0)},
        "hourly": {
            "time": [f"2026-09-25T{h:02d}:00" for h in hours],
            "temperature_2m": [temps.get(h, 20.0) for h in hours],
            "precipitation_probability": [(rain or {}).get(h, 0) for h in hours],
        },
    }


def fake_get(forecast_data: dict, geocoding: dict = ATHENS):
    calls = []

    def get(url, params, timeout):
        calls.append((url, params))
        return geocoding if url == GEOCODING_URL else forecast_data

    return get, calls


@pytest.mark.parametrize(
    ("spoken", "name"),
    [("θα είμαι στη Θεσσαλονίκη.", "Θεσσαλονίκη"), ("Αθήνα", "Αθήνα"), ("in New York", "New York"), ("σε", "")],
)
def test_place_name_drops_the_words_around_it(spoken, name):
    assert place_name(spoken) == name


def test_rest_of_today_only():
    data = hourly(14, {8: 5.0, 14: 24.4, 16: 27.6, 20: 16.0, 21: 15.0, 22: 14.0, 23: 13.0}, rain={9: 90, 18: 40})
    get, calls = fake_get(data)
    weather = forecast("στην Αθήνα", "el", get=get)
    assert weather is not None
    assert weather.place == "Αθήνα"
    assert (weather.now_c, weather.max_c, weather.min_c) == (24, 28, 13)  # the 5 °C at 8:00 is already past
    assert weather.evening_c == 16  # mean of 19:00 to 22:00
    assert weather.rain_prob == 40  # the 90 % at 9:00 is past
    assert calls[0] == (GEOCODING_URL, {"name": "Αθήνα", "count": 1, "language": "el", "format": "json"})
    assert calls[1][0] == FORECAST_URL and calls[1][1]["timezone"] == "auto"


def test_after_the_evening_the_evening_is_now():
    weather = forecast("Αθήνα", "el", get=fake_get(hourly(23, {23: 12.0}))[0])
    assert weather is not None and weather.evening_c == 12


def test_an_unknown_or_no_place_is_athens_said_by_its_name():
    get, calls = fake_get(hourly(10, {10: 20.0}), geocoding={"results": []})
    weather = forecast("Ατλαντίδα", "el", get=get)
    assert weather is not None and weather.place == "Αθήνα"
    assert calls[-1][1]["latitude"] == 37.9838  # Athens
    get, calls = fake_get(hourly(10, {10: 20.0}))
    weather = forecast(None, "en", get=get)
    assert weather is not None and weather.place == "Athens" and len(calls) == 1  # no place: no lookup, the forecast


def test_network_failure_is_no_weather():
    def failing(url, params, timeout):
        raise httpx.ConnectTimeout("slow")

    assert forecast("Αθήνα", "el", get=failing) is None


def test_malformed_answer_is_no_weather():
    assert forecast("Αθήνα", "el", get=fake_get({"current": {}})[0]) is None


def only_knows(*names: str):
    """A geocoder that finds Athens only by these names, like Open-Meteo with extra words around a place."""
    tried = []

    def get(url, params, timeout):
        if url == GEOCODING_URL:
            tried.append(params["name"])
            return ATHENS if params["name"] in names else {"results": []}
        return hourly(12, {})

    return get, tried


@pytest.mark.parametrize(
    ("spoken", "tried"),
    [
        ("θα είμαι στην Αθήνα σήμερα", ["Αθήνα"]),
        ("στην Αθήνα θα είμαι.", ["Αθήνα"]),
        ("στο κέντρο της Αθήνας", ["Αθήνας", "Αθήνα"]),
        ("Αθήνα Αττικής", ["Αθήνα Αττικής", "Αθήνα"]),
    ],
)
def test_extra_words_and_genitives_still_find_the_place(spoken, tried):
    get, calls = only_knows("Αθήνα")
    weather = forecast(spoken, "el", get=get)
    assert weather is not None and weather.place == "Αθήνα"
    assert set(tried) <= set(calls)  # every form is asked at once; the first found in order wins


def test_every_call_leaves_time_for_the_next():
    timeouts = []

    def get(url, params, timeout):
        timeouts.append(timeout)
        return ATHENS if url == GEOCODING_URL else hourly(12, {})

    assert forecast("Αθήνα", "el", get=get) is not None
    assert all(timeout <= 5.0 for timeout in timeouts)


@pytest.mark.parametrize(
    ("spoken", "first"),
    [
        ("I'm going to Athens", "Athens"),
        ("to Thessaloniki today", "Thessaloniki"),
        ("We are heading to Heraklion", "Heraklion"),
        ("πάω στη Θεσσαλονίκη", "Θεσσαλονίκη"),
    ],
)
def test_the_city_is_found_in_what_was_said_in_english_or_greek(spoken, first):
    assert candidates(spoken)[0] == first
