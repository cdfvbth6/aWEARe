"""The pitch's four garments (two photos, a top and a bottom each): whatever the model proposes, the rules end on the
same outfit. Photo 1: a white t-shirt with a stain and beige chinos. Photo 2: a creased light blue shirt and bright
green trousers. The outfit: the shirt (iron it) with the chinos; the t-shirt gives way to the shirt, the green
trousers clash with the blue shirt."""

import pytest

from ai.stylist import day_rules, enforce, read_occasion, rules_outfit
from models import Garment, Inventory


def garment(gid: str, category: str, color: str, family: str, formality: int, **extra) -> Garment:
    return Garment(
        id=gid, category=category, color=color, color_family=family, pattern="solid", fabric="cotton",
        formality=formality, wear=["casual", "work"] if formality >= 3 else ["home", "sport", "casual"],
        tactile_cue="", zone="mid-left", condition=extra.pop("condition", []), stain=extra.pop("stain", {"level": "none"}),
        **extra,
    )


WARDROBE = Inventory(
    items=[
        garment("g1", "tshirt", "white", "white", 2, stain={"level": "likely", "location": "chest"}),
        garment("g2", "trousers", "beige", "beige", 3),
        garment("g3", "shirt", "light blue", "blue", 3, condition=["wrinkled"]),
        garment("g4", "trousers", "bright green", "green", 2),
    ],
    frame_issues=[],
)
COFFEE = read_occasion("καφές με φίλους")


@pytest.mark.parametrize("proposal", [["g1", "g4"], ["g1", "g2"], ["g3", "g4"], ["g3", "g2"], ["g4", "g1"]])
def test_every_proposal_ends_on_the_shirt_with_the_chinos(proposal):
    result = enforce(WARDROBE, proposal, "Ταιριάζει.", "el", COFFEE)
    assert sorted(result.outfit) == ["g2", "g3"]
    assert result.warnings == []  # no clash left to warn about


def test_without_the_model_the_rules_choose_the_same():
    assert sorted(rules_outfit(WARDROBE, "el", COFFEE).outfit) == ["g2", "g3"]


def test_the_occasion_reads_as_casual_and_the_day_has_no_gap():
    assert (COFFEE.low, COFFEE.high) == (1, 3)
    day = day_rules(enforce(WARDROBE, ["g3", "g2"], "", "el", COFFEE), WARDROBE, None, "el", COFFEE)
    assert day.gaps == [] and day.warnings == []  # nothing missing: no extra line in the pitch
