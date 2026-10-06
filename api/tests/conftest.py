"""Shared test settings."""

import pytest

from ai import analyze, recommend


@pytest.fixture(autouse=True)
def any_number_of_garments(monkeypatch):
    """The demo's count of garments is off in tests; test_three_garments turns it on."""
    monkeypatch.setattr(analyze, "EXPECTED_GARMENTS", 0)


@pytest.fixture(autouse=True)
def no_weather(monkeypatch):
    """No test asks Open-Meteo: with no place the api looks up Athens, and the real weather would change the outfit.
    A test that needs the weather sets its own."""
    monkeypatch.setattr(recommend, "forecast", lambda place, lang: None)
