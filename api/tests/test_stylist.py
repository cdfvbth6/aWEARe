"""Stylist rules are pure: these tests make no network call and use no model."""

import pytest

from ai.stylist import DEFAULT_RANGE, enforce, formality_range, rules_outfit
from main import load_fixtures
from models import Garment, Inventory

INVENTORY = load_fixtures().inventory  # g1 stained shirt, g2 same shirt unstained, g3 jacket, g4 jeans, g5 shoes


def garment(
    gid: str, category: str, formality: int = 3, stain: str = "none", color: str = "μαύρο", condition: tuple = ()
) -> Garment:
    return Garment(
        id=gid,
        category=category,
        color=color,
        pattern="solid",
        formality=formality,
        tactile_cue="κουμπιά",
        zone="center",
        condition=list(condition),
        stain={"level": stain},
    )


@pytest.mark.parametrize(
    ("occasion", "expected"),
    [("γάμος", (4, 5)), ("Δουλειά", (3, 4)), ("βραδινή έξοδος", (2, 4)), ("gym", (1, 2)), ("coffee with Anna", (1, 3))],
)
def test_mapped_occasions(occasion, expected):
    assert formality_range(occasion) == expected


@pytest.mark.parametrize("occasion", ["", "κάτι άλλο", "🎉", "x" * 200])
def test_unmapped_occasion_gets_the_default_and_never_raises(occasion):
    assert formality_range(occasion) == DEFAULT_RANGE


def test_stained_shirt_is_swapped_for_its_unstained_twin():
    result = enforce(INVENTORY, ["g1", "g4", "g5"], "Ταιριάζει.", "el", (2, 4))
    assert result.outfit == ["g2", "g4", "g5"]
    assert "χωρίς ορατό λεκέ" in result.rationale
    assert result.warnings == []


def test_model_rationale_is_kept_when_nothing_was_swapped():
    result = enforce(INVENTORY, ["g2", "g4", "g5"], "Ταιριάζει.", "el", (2, 4))
    assert result.rationale == "Ταιριάζει."


def test_unknown_and_repeated_ids_are_dropped():
    assert enforce(INVENTORY, ["g2", "g99", "g2"], "", "el", (2, 4)).outfit == ["g2"]


def test_a_forced_stained_item_gets_a_warning():
    inventory = Inventory(items=[garment("g1", "shirt", stain="likely"), garment("g2", "jeans")], frame_issues=[])
    result = enforce(inventory, ["g1", "g2"], "", "el", (2, 4))
    assert result.outfit == ["g1", "g2"]
    assert result.warnings and "λεκές" in result.warnings[0]


def test_same_category_item_in_the_formality_range_wins_at_equal_stain():
    inventory = Inventory(items=[garment("g1", "shirt", formality=1), garment("g2", "shirt", formality=4)], frame_issues=[])
    assert enforce(inventory, ["g1"], "", "en", (4, 5)).outfit == ["g2"]


def test_rules_outfit_without_the_model():
    result = rules_outfit(INVENTORY, "el", (3, 4))
    assert result.outfit == ["g2", "g4", "g5", "g3"]  # top, bottom, shoes, jacket for a formal occasion
    assert all(i in {g.id for g in INVENTORY.items} for i in result.outfit)
    assert result.warnings == []


def test_rules_outfit_on_an_empty_inventory():
    assert rules_outfit(Inventory(items=[], frame_issues=[]), "el", DEFAULT_RANGE).outfit == []


def weather(evening: int = 20, low: int = 18, rain: int = 0):
    from models import Weather

    return Weather(place="Αθήνα", now_c=22, min_c=low, max_c=26, evening_c=evening, rain_prob=rain)


def test_cool_evening_adds_the_free_jacket_and_says_why():
    from ai.stylist import weather_rules
    from models import Recommendation

    base = Recommendation(outfit=["g2", "g4", "g5"], rationale="Ταιριάζει.", warnings=[])
    result = weather_rules(base, INVENTORY, weather(evening=15), "el", (2, 4))
    assert result.outfit == ["g2", "g4", "g5", "g3"]
    assert "15 βαθμούς" in result.warnings[0]
    assert result.weather is not None and result.weather.place == "Αθήνα"


def test_warm_day_keeps_the_outfit_and_rain_means_umbrella():
    from ai.stylist import weather_rules
    from models import Recommendation

    base = Recommendation(outfit=["g2", "g4", "g5"], rationale="Ταιριάζει.", warnings=[])
    result = weather_rules(base, INVENTORY, weather(rain=70), "el", (2, 4))
    assert result.outfit == ["g2", "g4", "g5"]
    assert result.warnings == ["Πιθανότητα βροχής 70 τοις εκατό: πάρε και ομπρέλα."]


def test_no_weather_changes_nothing():
    from ai.stylist import weather_rules
    from models import Recommendation

    base = Recommendation(outfit=["g2"], rationale="", warnings=[])
    assert weather_rules(base, INVENTORY, None, "el", (2, 4)) == base

def test_a_wrinkled_shirt_is_swapped_for_its_smooth_twin():
    inventory = Inventory(
        items=[garment("g1", "shirt", condition=("wrinkled",)), garment("g2", "shirt"), garment("g3", "jeans")],
        frame_issues=[],
    )
    assert enforce(inventory, ["g1", "g3"], "Ταιριάζει.", "el", (2, 4)).outfit == ["g2", "g3"]


def test_a_stain_weighs_more_than_wrinkles():
    inventory = Inventory(
        items=[garment("g1", "shirt", stain="likely"), garment("g2", "shirt", condition=("wrinkled",))],
        frame_issues=[],
    )
    assert enforce(inventory, ["g1"], "Ταιριάζει.", "el", (2, 4)).outfit == ["g2"]


def test_inside_out_is_not_a_reason_to_swap():
    inventory = Inventory(
        items=[garment("g1", "shirt", condition=("inside_out",)), garment("g2", "shirt")], frame_issues=[]
    )
    assert enforce(inventory, ["g1"], "Ταιριάζει.", "el", (2, 4)).outfit == ["g1"]
