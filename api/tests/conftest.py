"""Shared test settings."""

import pytest

from ai import analyze


@pytest.fixture(autouse=True)
def any_number_of_garments(monkeypatch):
    """The demo's rule of exactly three garments is off in tests; test_three_garments turns it on."""
    monkeypatch.setattr(analyze, "EXPECTED_GARMENTS", 0)
