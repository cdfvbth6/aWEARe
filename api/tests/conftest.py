"""Shared test settings."""

import pytest

from ai import analyze


@pytest.fixture(autouse=True)
def any_number_of_garments(monkeypatch):
    """The demo's rules (a count, one top and one bottom) are off in tests; test_three_garments turns them on."""
    monkeypatch.setattr(analyze, "EXPECTED_GARMENTS", 0)
    monkeypatch.setattr(analyze, "DEMO_LAYOUT", False)
