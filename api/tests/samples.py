"""Sample answers for the tests, one file each in tests/samples/, validated against the contract.

The app never serves them: without the model it says so.
"""

from pathlib import Path
from typing import NamedTuple

from ai.schemas import LlmCare
from models import CareLabel, Inventory, LiveView, Recommendation, StainSpot, Weather

SAMPLES = Path(__file__).resolve().parent / "samples"


class Fixtures(NamedTuple):
    """One sample per answer shape."""

    inventory: Inventory
    recommendation: Recommendation
    care_label: CareLabel
    live_view: LiveView
    weather: Weather
    stain_spot: StainSpot
    care: LlmCare  # per-garment advice, before the laundry rules


def load_fixtures() -> Fixtures:
    """Validated on load, so the samples can never drift from the contract."""

    def read(name: str) -> str:
        return (SAMPLES / f"{name}.json").read_text(encoding="utf-8")

    return Fixtures(
        inventory=Inventory.model_validate_json(read("analyze")),
        recommendation=Recommendation.model_validate_json(read("recommend")),
        care_label=CareLabel.model_validate_json(read("care_label")),
        live_view=LiveView.model_validate_json(read("live")),
        weather=Weather.model_validate_json(read("weather")),
        stain_spot=StainSpot.model_validate_json(read("stain")),
        care=LlmCare.model_validate_json(read("care")),
    )
