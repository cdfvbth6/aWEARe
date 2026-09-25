"""Stylist rules are pure: these tests make no network call and use no model."""

import pytest

from ai import stylist
from ai.stylist import DEFAULT_RANGE, day_rules, enforce, formality_range, rules_outfit
from main import load_fixtures
from models import GapKind, Garment, Inventory

INVENTORY = load_fixtures().inventory  # g1 stained shirt, g2 same shirt unstained, g3 jacket, g4 jeans, g5 shoes


def garment(
    gid: str,
    category: str,
    formality: int = 3,
    stain: str = "none",
    color: str = "μαύρο",
    condition: tuple = (),
    family: str = "black",
    pattern: str = "solid",
    fabric: str = "cotton",
) -> Garment:
    return Garment(
        id=gid,
        category=category,
        color=color,
        color_family=family,
        pattern=pattern,
        fabric=fabric,
        formality=formality,
        tactile_cue="κουμπιά",
        zone="center",
        condition=list(condition),
        stain={"level": stain},
    )


@pytest.mark.parametrize(
    ("occasion", "expected"),
    [("γάμος", (4, 5)), ("Δουλειά", (3, 4)), ("βραδινή έξοδος", (2, 4)), ("gym", (2, 2)), ("coffee with Anna", (2, 3)), ("σπίτι", (1, 2))],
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
    outfit = enforce(INVENTORY, ["g2", "g99", "g2"], "", "el", (2, 4)).outfit
    assert outfit[0] == "g2" and outfit.count("g2") == 1 and "g99" not in outfit


def test_a_forced_stained_item_gets_a_warning():
    inventory = Inventory(items=[garment("g1", "shirt", stain="likely"), garment("g2", "jeans")], frame_issues=[])
    result = enforce(inventory, ["g1", "g2"], "", "el", (2, 4))
    assert result.outfit == ["g1", "g2"]
    assert result.warnings and "λεκές" in result.warnings[0]


def test_formality_alone_never_overrules_the_model():
    # Once the code swapped this shirt for the white one and the model's rationale still named the red one.
    inventory = Inventory(
        items=[garment("g1", "shirt", formality=2, family="red", color="κόκκινο"), garment("g2", "shirt", formality=4)],
        frame_issues=[],
    )
    result = enforce(inventory, ["g1"], "Το κόκκινο πουκάμισο.", "el", (4, 5))
    assert result.outfit == ["g1"]
    assert result.rationale == "Το κόκκινο πουκάμισο."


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
    from models import Recommendation

    base = Recommendation(outfit=["g2", "g4", "g5"], rationale="Ταιριάζει.", warnings=[])
    result = day_rules(base, INVENTORY, weather(evening=15), "el", (2, 4))
    assert result.outfit == ["g2", "g4", "g5", "g3"]
    assert result.warnings == ["Θα πέσει στους 15 βαθμούς, γι' αυτό πρόσθεσα και τη ζακέτα σου, τη μαύρη."]
    assert result.weather is not None and result.weather.place == "Αθήνα"


def test_warm_day_keeps_the_outfit_and_rain_means_umbrella():
    from models import Recommendation

    base = Recommendation(outfit=["g2", "g4", "g5"], rationale="Ταιριάζει.", warnings=[])
    result = day_rules(base, INVENTORY, weather(rain=70), "el", (2, 4))
    assert result.outfit == ["g2", "g4", "g5"]
    assert result.warnings == ["Πιθανότητα βροχής 70 τοις εκατό: πάρε και ομπρέλα."]
    assert [gap.kind for gap in result.gaps] == ["rain"]


def test_no_weather_changes_nothing():
    from models import Recommendation

    base = Recommendation(outfit=["g2"], rationale="", warnings=[])
    assert day_rules(base, INVENTORY, None, "el", (2, 4)) == base


def test_nothing_formal_enough_is_said_and_becomes_a_gap():
    from models import Recommendation

    base = Recommendation(outfit=["g2", "g4", "g5"], rationale="", warnings=[])
    result = day_rules(base, INVENTORY, None, "el", (4, 5))  # a wedding; the shirt is 3, the jeans 2
    assert [gap.kind for gap in result.gaps] == ["more_formal"]
    assert result.warnings == ["Για την περίσταση δεν βλέπω κάτι πιο επίσημο: διάλεξα τα πιο κοντινά."]
    gym = day_rules(base, INVENTORY, None, "el", (1, 1))
    assert [gap.kind for gap in gym.gaps] == ["more_casual"]


def test_a_cool_evening_without_any_jacket_is_a_warm_layer_gap():
    from models import Recommendation

    no_jacket = Inventory(items=[g for g in INVENTORY.items if g.category != "jacket"], frame_issues=[])
    base = Recommendation(outfit=["g2", "g4", "g5"], rationale="", warnings=[])
    result = day_rules(base, no_jacket, weather(evening=12), "el", (2, 4))
    assert result.gaps[0].model_dump() == {"kind": "warm_layer", "category": "jacket"}
    assert "δεν βλέπω ζακέτα" in result.warnings[0]


def test_a_stained_item_left_in_the_outfit_is_an_unstained_gap():
    from models import Recommendation

    base = Recommendation(outfit=["g1", "g4", "g5"], rationale="", warnings=[])  # g1: the stained shirt
    result = day_rules(base, INVENTORY, None, "el", (2, 4))
    assert [gap.model_dump() for gap in result.gaps] == [{"kind": "unstained", "category": "shirt"}]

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


def test_a_stained_garment_swapped_for_a_different_looking_one_replaces_the_rationale():
    inventory = Inventory(
        items=[garment("g1", "shirt", stain="likely", family="blue"), garment("g2", "shirt", family="white")],
        frame_issues=[],
    )
    result = enforce(inventory, ["g1"], "Το μπλε πουκάμισο.", "el", (2, 4))
    assert result.outfit == ["g2"]
    assert result.rationale == stylist.RATIONALES["other_stain"]["el"]


def test_one_garment_per_category():
    inventory = Inventory(items=[garment("g1", "shirt"), garment("g2", "shirt"), garment("g3", "jeans")], frame_issues=[])
    assert enforce(inventory, ["g1", "g2", "g3"], "", "el", (2, 4)).outfit == ["g1", "g3"]


def test_a_top_gets_a_bottom_and_shoes_and_keeps_the_rationale():
    inventory = Inventory(items=[garment("g1", "shirt"), garment("g2", "jeans"), garment("g3", "shoes")], frame_issues=[])
    result = enforce(inventory, ["g1"], "Ταιριάζει.", "el", (2, 4))
    assert result.outfit == ["g1", "g2", "g3"]
    assert result.rationale == "Ταιριάζει."  # nothing it said changed


def test_two_patterns_are_fixed_with_a_plain_garment():
    inventory = Inventory(
        items=[
            garment("g1", "shirt", pattern="striped"),
            garment("g2", "trousers", pattern="checked"),
            garment("g3", "trousers"),
        ],
        frame_issues=[],
    )
    result = enforce(inventory, ["g1", "g2"], "Ριγέ με καρό.", "el", (2, 4))
    assert result.outfit == ["g1", "g3"]
    assert result.rationale == stylist.RATIONALES["clash"]["el"]
    assert result.warnings == []


def test_two_strong_colours_are_fixed_and_denim_goes_with_anything():
    inventory = Inventory(
        items=[
            garment("g1", "shirt", family="red"),
            garment("g2", "skirt", family="green"),
            garment("g3", "skirt", family="black"),
            garment("g4", "jeans", family="blue", fabric="denim"),
        ],
        frame_issues=[],
    )
    assert enforce(inventory, ["g1", "g2"], "", "el", (2, 4)).outfit == ["g1", "g3"]
    assert stylist.clashes([inventory.items[0], inventory.items[3]]) == []  # red with blue jeans is fine


def test_a_clash_that_cannot_be_fixed_is_said_honestly():
    inventory = Inventory(
        items=[garment("g1", "shirt", family="red"), garment("g2", "skirt", family="green")], frame_issues=[]
    )
    result = enforce(inventory, ["g1", "g2"], "Ταιριάζει.", "el", (2, 4))
    assert result.outfit == ["g1", "g2"]
    assert result.warnings == [stylist.CLASH_WARNINGS["colors"]["el"]]


def test_a_clash_is_never_fixed_with_a_stained_garment():
    inventory = Inventory(
        items=[garment("g1", "shirt", family="red"), garment("g2", "skirt", family="green"),
               garment("g3", "skirt", family="black", stain="likely")],
        frame_issues=[],
    )
    assert enforce(inventory, ["g1", "g2"], "", "el", (2, 4)).outfit == ["g1", "g2"]


def test_rules_outfit_picks_colours_that_go_together():
    inventory = Inventory(
        items=[garment("g1", "shirt", family="red"), garment("g2", "skirt", family="green"),
               garment("g3", "skirt", family="beige")],
        frame_issues=[],
    )
    assert rules_outfit(inventory, "el", (2, 4)).outfit == ["g1", "g3"]


def test_a_stain_on_the_back_is_said_to_be_there():
    item = garment("g1", "shirt", stain="likely", color="γαλάζιο")
    back = item.model_copy(update={"stain": item.stain.model_copy(update={"side": "back"})})
    assert "πίσω πλευρά" in stylist.stain_warning(back, "el")
    assert "πίσω" not in stylist.stain_warning(item, "el")


def test_pyjamas_never_go_out_for_coffee():
    inventory = Inventory(
        items=[
            garment("g1", "sleepwear", formality=1, family="pink", pattern="printed"),
            garment("g2", "tshirt", formality=2, family="white"),
            garment("g3", "jeans", formality=2, family="navy", fabric="denim"),
        ],
        frame_issues=[],
    )
    allowed = stylist.formality_range("για καφέ με φίλους")
    result = stylist.enforce(inventory, ["g1", "g3"], "Η ροζ πιτζάμα είναι τέλεια.", "el", allowed)
    assert result.outfit == ["g3", "g2"]
    assert "πιτζάμα" not in result.rationale
    assert "g1" not in stylist.rules_outfit(inventory, "el", allowed).outfit


def test_formality_1_is_for_home_whatever_the_category():
    top = garment("g1", "tshirt", formality=1)
    assert stylist.home_only(top)
    inventory = Inventory(items=[top, garment("g2", "tshirt", formality=2), garment("g3", "jeans")], frame_issues=[])
    result = stylist.enforce(inventory, ["g1", "g3"], "ok", "el", stylist.formality_range("βόλτα"))
    assert "g1" not in result.outfit and "g2" in result.outfit


def test_only_pyjamas_for_going_out_is_said_honestly():
    inventory = Inventory(items=[garment("g1", "sleepwear", formality=1)], frame_issues=[])
    allowed = stylist.formality_range("καφές")
    result = stylist.enforce(inventory, ["g1"], "Φόρεσε την πιτζάμα.", "el", allowed)
    assert result.outfit == []
    assert result.rationale == stylist.RATIONALES["all_home_only"]["el"]
    day = stylist.day_rules(result, inventory, None, "el", allowed)
    assert [gap.kind for gap in day.gaps] == [GapKind.MORE_FORMAL]


def test_at_home_pyjamas_are_fine():
    inventory = Inventory(items=[garment("g1", "sleepwear", formality=1)], frame_issues=[])
    allowed = stylist.formality_range("μένω σπίτι")
    assert allowed == (1, 2)
    assert stylist.enforce(inventory, ["g1"], "Άνετα.", "el", allowed).outfit == ["g1"]


def test_an_occasion_not_understood_leaves_the_pyjamas_home():
    assert stylist.formality_range("κάτι άσχετο")[0] > stylist.HOME_ONLY_FORMALITY
    assert stylist.formality_range("γυμναστήριο")[0] > stylist.HOME_ONLY_FORMALITY
