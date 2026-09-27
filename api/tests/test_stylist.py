"""Stylist rules are pure: these tests make no network call and use no model."""

import pytest

from ai import stylist
from ai.stylist import DEFAULT_OCCASION, Occasion, day_rules, enforce, read_occasion, rules_outfit
from models import GapKind, Garment, Inventory, Wear
from tests.samples import load_fixtures

INVENTORY = load_fixtures().inventory  # g1 stained shirt, g2 same shirt unstained, g3 cardigan, g4 jeans, g5 shoes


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
    wear: tuple = (),
    damage: str | None = None,
) -> Garment:
    return Garment(
        id=gid,
        category=category,
        color=color,
        color_family=family,
        pattern=pattern,
        fabric=fabric,
        formality=formality,
        wear=list(wear),
        tactile_cue="κουμπιά",
        zone="center",
        condition=list(condition),
        damage=damage,
        stain={"level": stain},
    )


@pytest.mark.parametrize(
    ("occasion", "expected"),
    [
        ("γάμος", Occasion(4, 5, Wear.FORMAL)),
        ("Δουλειά", Occasion(3, 4, Wear.WORK)),
        ("βραδινή έξοδος", Occasion(2, 4, Wear.EVENING)),
        ("gym", Occasion(1, 2, Wear.SPORT)),
        ("coffee with Anna", Occasion(1, 3, Wear.CASUAL)),
        ("μένω σπίτι", Occasion(1, 2, Wear.HOME)),
    ],
)
def test_mapped_occasions(occasion, expected):
    assert read_occasion(occasion) == expected


@pytest.mark.parametrize("occasion", ["", "κάτι άλλο", "🎉", "x" * 200])
def test_unmapped_occasion_gets_the_default_and_never_raises(occasion):
    assert read_occasion(occasion) == DEFAULT_OCCASION


def test_stained_shirt_is_swapped_for_its_unstained_twin():
    result = enforce(INVENTORY, ["g1", "g4", "g5"], "Ταιριάζει.", "el", Occasion(2, 4))
    assert result.outfit == ["g2", "g4", "g5"]
    assert "χωρίς ορατό λεκέ" in result.rationale
    assert result.warnings == []


def test_model_rationale_is_kept_when_nothing_was_swapped():
    result = enforce(INVENTORY, ["g2", "g4", "g5"], "Ταιριάζει.", "el", Occasion(2, 4))
    assert result.rationale == "Ταιριάζει."


def test_unknown_and_repeated_ids_are_dropped():
    outfit = enforce(INVENTORY, ["g2", "g99", "g2"], "", "el", Occasion(2, 4)).outfit
    assert outfit[0] == "g2" and outfit.count("g2") == 1 and "g99" not in outfit


def test_a_forced_stained_item_stays_when_there_is_no_other():
    inventory = Inventory(items=[garment("g1", "shirt", stain="likely"), garment("g2", "jeans")], frame_issues=[])
    result = enforce(inventory, ["g1", "g2"], "", "el", Occasion(2, 4))
    assert result.outfit == ["g1", "g2"]  # the web says its stain with the outfit (outfitNote)


def test_the_occasion_overrules_the_model_and_its_rationale_goes():
    # A shirt far too casual for a wedding gives way to the dressier one; the rationale no longer names the red one.
    inventory = Inventory(
        items=[garment("g1", "shirt", formality=2, family="red", color="κόκκινο"), garment("g2", "shirt", formality=4)],
        frame_issues=[],
    )
    result = enforce(inventory, ["g1"], "Το κόκκινο πουκάμισο.", "el", Occasion(4, 5))
    assert result.outfit == ["g2"]
    assert result.rationale == stylist.RATIONALES["occasion"]["el"]


def owners_gym_test() -> Inventory:
    """The owner's test: a stained white t-shirt and blue shorts in the first photo, a brown t-shirt and green jeans
    in the second; the brown t-shirt only "casual" in the model's words, the jeans even "sport"."""
    return Inventory(
        items=[
            garment("g1", "tshirt", formality=1, stain="possible", family="white", color="λευκό", wear=(Wear.SPORT,)),
            garment("g2", "shorts", formality=1, family="blue", color="μπλε", wear=(Wear.SPORT, Wear.CASUAL)),
            garment("g3", "tshirt", formality=2, family="brown", color="καφέ", wear=(Wear.CASUAL,)),
            garment("g4", "jeans", formality=2, family="green", color="πράσινο", fabric="denim", wear=(Wear.SPORT,)),
        ],
        frame_issues=[],
    )


def test_for_the_gym_the_clean_t_shirt_and_the_shorts_whatever_the_model_chose():
    # The white t-shirt suits the gym but has a stain; the brown one suits it and has none. Jeans never suit it.
    gym = read_occasion("θα πάω γυμναστήριο")
    both = enforce(owners_gym_test(), ["g1", "g4"], "Η λευκή με το πράσινο.", "el", gym)
    assert both.outfit == ["g3", "g2"]
    assert both.rationale == stylist.RATIONALES["flaw_occasion"]["el"]
    jeans = enforce(owners_gym_test(), ["g3", "g4"], "Το καφέ με το πράσινο.", "el", gym)
    assert jeans.outfit == ["g3", "g2"] and jeans.rationale == stylist.RATIONALES["occasion"]["el"]
    right = enforce(owners_gym_test(), ["g3", "g2"], "Άνετα για προπόνηση.", "el", gym)
    assert right.outfit == ["g3", "g2"] and right.rationale == "Άνετα για προπόνηση."  # the model's own words stay
    assert rules_outfit(owners_gym_test(), "el", gym).outfit == ["g3", "g2"]
    assert day_rules(right, owners_gym_test(), None, "el", gym).warnings == []


def test_a_stain_gives_way_only_to_a_garment_that_suits_the_occasion():
    # Stained gym shorts still beat clean jeans for the gym (the stain is pointed at after the outfit); a clean
    # pair of shorts beats both.
    shorts = garment("g1", "shorts", formality=1, stain="possible", wear=(Wear.SPORT,))
    jeans = garment("g2", "jeans", formality=2, wear=(Wear.CASUAL,))
    top = garment("g3", "tshirt", formality=1, wear=(Wear.SPORT,))
    gym = read_occasion("gym")
    assert enforce(Inventory(items=[shorts, jeans, top], frame_issues=[]), ["g3", "g2"], "ok", "en", gym).outfit == [
        "g3",
        "g1",
    ]
    clean = garment("g4", "shorts", formality=1, wear=(Wear.SPORT,))
    items = [shorts, jeans, top, clean]
    assert enforce(Inventory(items=items, frame_issues=[]), ["g3", "g1"], "ok", "en", gym).outfit == ["g3", "g4"]


def test_what_does_not_suit_the_occasion_is_said_when_nothing_else_is_there():
    only_jeans = Inventory(items=[garment("g1", "tshirt", wear=(Wear.SPORT,)), garment("g2", "jeans")], frame_issues=[])
    result = enforce(only_jeans, ["g1", "g2"], "ok", "el", read_occasion("γυμναστήριο"))
    assert result.outfit == ["g1", "g2"]
    day = day_rules(result, only_jeans, None, "el", read_occasion("γυμναστήριο"))
    assert day.warnings == ["Δεν βλέπω κάτι πιο άνετο. Θα ταίριαζε μια φόρμα με αθλητικά."]


def test_rules_outfit_without_the_model():
    result = rules_outfit(INVENTORY, "el", read_occasion("δουλειά"))
    assert result.outfit == ["g2", "g4", "g5", "g3"]  # top, bottom, shoes, the cardigan for a formal occasion
    assert all(i in {g.id for g in INVENTORY.items} for i in result.outfit)
    assert result.warnings == []


def test_rules_outfit_on_an_empty_inventory():
    assert rules_outfit(Inventory(items=[], frame_issues=[]), "el", DEFAULT_OCCASION).outfit == []


def weather(evening: int = 20, low: int = 18, rain: int = 0):
    from models import Weather

    return Weather(place="Αθήνα", now_c=22, min_c=low, max_c=26, evening_c=evening, rain_prob=rain)


def test_cool_evening_adds_a_free_layer_and_says_why():
    from models import Recommendation

    base = Recommendation(outfit=["g2", "g4", "g5"], rationale="Ταιριάζει.", warnings=[])
    result = day_rules(base, INVENTORY, weather(evening=15), "el", Occasion(2, 4))
    assert result.outfit == ["g2", "g4", "g5", "g3"]
    assert result.warnings == ["Θα πέσει στους 15 βαθμούς: πρόσθεσα κάτι ζεστό."]
    assert result.weather is not None and result.weather.place == "Αθήνα"


def test_warm_day_keeps_the_outfit_and_rain_means_umbrella():
    from models import Recommendation

    base = Recommendation(outfit=["g2", "g4", "g5"], rationale="Ταιριάζει.", warnings=[])
    result = day_rules(base, INVENTORY, weather(rain=70), "el", Occasion(2, 4))
    assert result.outfit == ["g2", "g4", "g5"]
    assert result.warnings == ["Ίσως βρέξει: πάρε ομπρέλα."]
    assert [gap.kind for gap in result.gaps] == ["rain"]


def test_no_weather_changes_nothing():
    from models import Recommendation

    base = Recommendation(outfit=["g2"], rationale="", warnings=[])
    assert day_rules(base, INVENTORY, None, "el", Occasion(2, 4)) == base


def test_nothing_formal_enough_is_said_and_becomes_a_gap():
    from models import Recommendation

    base = Recommendation(outfit=["g2", "g4", "g5"], rationale="", warnings=[])
    result = day_rules(base, INVENTORY, None, "el", Occasion(4, 5))  # a wedding; the shirt is 3, the jeans 2
    assert [gap.kind for gap in result.gaps] == ["more_formal"]
    assert result.warnings == ["Δεν βλέπω κάτι πιο επίσημο. Θα ταίριαζε ένα πουκάμισο με σακάκι, ή ένα φόρεμα."]
    gym = day_rules(base, INVENTORY, None, "el", Occasion(1, 1))
    assert [gap.kind for gap in gym.gaps] == ["more_casual"]


def test_a_cool_evening_without_any_layer_is_a_warm_layer_gap():
    from models import Recommendation

    no_layer = Inventory(items=[g for g in INVENTORY.items if g.category not in stylist.WARM_LAYERS], frame_issues=[])
    base = Recommendation(outfit=["g2", "g4", "g5"], rationale="", warnings=[])
    result = day_rules(base, no_layer, weather(evening=12), "el", Occasion(2, 4))
    assert result.gaps[0].model_dump() == {"kind": "warm_layer", "category": None}
    assert "δεν βλέπω πανωφόρι" in result.warnings[0]


def test_any_warm_layer_keeps_a_cool_evening_warm():
    from models import Recommendation

    inventory = Inventory(
        items=[garment("g1", "shirt"), garment("g2", "jeans"), garment("g3", "coat")], frame_issues=[]
    )
    base = Recommendation(outfit=["g1", "g2"], rationale="", warnings=[])
    assert day_rules(base, inventory, weather(evening=8), "el", Occasion(2, 4)).outfit == ["g1", "g2", "g3"]


def test_a_stained_item_left_in_the_outfit_is_an_unstained_gap():
    from models import Recommendation

    base = Recommendation(outfit=["g1", "g4", "g5"], rationale="", warnings=[])  # g1: the stained shirt
    result = day_rules(base, INVENTORY, None, "el", Occasion(2, 4))
    assert [gap.model_dump() for gap in result.gaps] == [{"kind": "unstained", "category": "shirt"}]

def test_a_wrinkled_shirt_is_swapped_for_its_smooth_twin():
    inventory = Inventory(
        items=[garment("g1", "shirt", condition=("wrinkled",)), garment("g2", "shirt"), garment("g3", "jeans")],
        frame_issues=[],
    )
    assert enforce(inventory, ["g1", "g3"], "Ταιριάζει.", "el", Occasion(2, 4)).outfit == ["g2", "g3"]


def test_a_stain_weighs_more_than_wrinkles():
    inventory = Inventory(
        items=[garment("g1", "shirt", stain="likely"), garment("g2", "shirt", condition=("wrinkled",))],
        frame_issues=[],
    )
    assert enforce(inventory, ["g1"], "Ταιριάζει.", "el", Occasion(2, 4)).outfit == ["g2"]


def test_inside_out_is_not_a_reason_to_swap():
    inventory = Inventory(
        items=[garment("g1", "shirt", condition=("inside_out",)), garment("g2", "shirt")], frame_issues=[]
    )
    assert enforce(inventory, ["g1"], "Ταιριάζει.", "el", Occasion(2, 4)).outfit == ["g1"]


def test_a_stained_garment_swapped_for_a_different_looking_one_replaces_the_rationale():
    inventory = Inventory(
        items=[garment("g1", "shirt", stain="likely", family="blue"), garment("g2", "shirt", family="white")],
        frame_issues=[],
    )
    result = enforce(inventory, ["g1"], "Το μπλε πουκάμισο.", "el", Occasion(2, 4))
    assert result.outfit == ["g2"]
    assert result.rationale == stylist.RATIONALES["other_stain"]["el"]


def test_one_garment_per_category():
    inventory = Inventory(items=[garment("g1", "shirt"), garment("g2", "shirt"), garment("g3", "jeans")], frame_issues=[])
    assert enforce(inventory, ["g1", "g2", "g3"], "", "el", Occasion(2, 4)).outfit == ["g1", "g3"]


def test_a_top_gets_a_bottom_and_shoes_and_keeps_the_rationale():
    inventory = Inventory(items=[garment("g1", "shirt"), garment("g2", "jeans"), garment("g3", "shoes")], frame_issues=[])
    result = enforce(inventory, ["g1"], "Ταιριάζει.", "el", Occasion(2, 4))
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
    result = enforce(inventory, ["g1", "g2"], "Ριγέ με καρό.", "el", Occasion(2, 4))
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
    assert enforce(inventory, ["g1", "g2"], "", "el", Occasion(2, 4)).outfit == ["g1", "g3"]
    assert stylist.clashes([inventory.items[0], inventory.items[3]]) == []  # red with blue jeans is fine


def test_a_clash_that_cannot_be_fixed_is_said_honestly():
    inventory = Inventory(
        items=[garment("g1", "shirt", family="red"), garment("g2", "skirt", family="green")], frame_issues=[]
    )
    result = enforce(inventory, ["g1", "g2"], "Ταιριάζει.", "el", Occasion(2, 4))
    assert result.outfit == ["g1", "g2"]
    assert result.warnings == [stylist.CLASH_WARNINGS["colors"]["el"]]


def test_a_clash_is_never_fixed_with_a_stained_garment():
    inventory = Inventory(
        items=[garment("g1", "shirt", family="red"), garment("g2", "skirt", family="green"),
               garment("g3", "skirt", family="black", stain="likely")],
        frame_issues=[],
    )
    assert enforce(inventory, ["g1", "g2"], "", "el", Occasion(2, 4)).outfit == ["g1", "g2"]


def test_rules_outfit_picks_colours_that_go_together():
    inventory = Inventory(
        items=[garment("g1", "shirt", family="red"), garment("g2", "skirt", family="green"),
               garment("g3", "skirt", family="beige")],
        frame_issues=[],
    )
    assert rules_outfit(inventory, "el", Occasion(2, 4)).outfit == ["g1", "g3"]


def test_a_stain_is_not_said_here_but_by_the_web_with_the_outfit():
    # The web has the words for each kind of garment (outfitNote); here they came out as "το ρούχο χρώματος μπλε".
    items = [garment("g1", "shirt", stain="likely"), garment("g2", "jeans")]
    result = enforce(Inventory(items=items, frame_issues=[]), ["g1", "g2"], "Ταιριάζει.", "el", Occasion(2, 4))
    assert result.outfit == ["g1", "g2"] and result.warnings == []


def test_of_two_identical_garments_the_one_that_needs_no_ironing_and_the_rationale_says_so():
    items = [garment("g1", "shirt", condition=["wrinkled"]), garment("g2", "shirt"), garment("g3", "jeans")]
    result = enforce(Inventory(items=items, frame_issues=[]), ["g1", "g3"], "Ταιριάζει.", "el", Occasion(2, 4))
    assert result.outfit == ["g2", "g3"]
    assert result.rationale == stylist.RATIONALES["twin_wrinkled"]["el"]
    alone = [garment("g1", "shirt", condition=["wrinkled"]), garment("g3", "jeans")]
    kept = enforce(Inventory(items=alone, frame_issues=[]), ["g1", "g3"], "Ταιριάζει.", "el", Occasion(2, 4))
    assert kept.outfit == ["g1", "g3"] and kept.rationale == "Ταιριάζει."  # no twin: it stays, the web says it


def test_pyjamas_never_go_out_for_coffee():
    inventory = Inventory(
        items=[
            garment("g1", "sleepwear", formality=1, family="pink", pattern="printed"),
            garment("g2", "tshirt", formality=2, family="white"),
            garment("g3", "jeans", formality=2, family="navy", fabric="denim"),
        ],
        frame_issues=[],
    )
    allowed = stylist.read_occasion("για καφέ με φίλους")
    result = stylist.enforce(inventory, ["g1", "g3"], "Η ροζ πιτζάμα είναι τέλεια.", "el", allowed)
    assert result.outfit == ["g3", "g2"]
    assert "πιτζάμα" not in result.rationale
    assert "g1" not in stylist.rules_outfit(inventory, "el", allowed).outfit


def test_a_garment_meant_for_home_alone_stays_home():
    top = garment("g1", "tshirt", formality=1, wear=[Wear.HOME])
    assert stylist.home_only(top)
    inventory = Inventory(items=[top, garment("g2", "tshirt", formality=2), garment("g3", "jeans")], frame_issues=[])
    result = stylist.enforce(inventory, ["g1", "g3"], "ok", "el", stylist.read_occasion("βόλτα"))
    assert "g1" not in result.outfit and "g2" in result.outfit


def test_a_casual_t_shirt_of_formality_1_still_goes_out():
    # Formality alone kept 3 in 10 everyday garments home in the first eval run.
    top = garment("g1", "tshirt", formality=1, wear=[Wear.HOME, Wear.SPORT, Wear.CASUAL])
    inventory = Inventory(items=[top, garment("g2", "jeans")], frame_issues=[])
    assert not stylist.home_only(top)
    assert stylist.enforce(inventory, ["g1", "g2"], "ok", "el", stylist.read_occasion("καφές")).outfit == ["g1", "g2"]


def test_the_kind_of_occasion_ranks_the_garments_the_rules_pick():
    sport = garment("g1", "tshirt", formality=2, wear=[Wear.SPORT, Wear.CASUAL])
    shirt = garment("g2", "shirt", formality=2, wear=[Wear.CASUAL, Wear.WORK])
    shorts = garment("g3", "trousers", formality=2, wear=[Wear.SPORT])
    inventory = Inventory(items=[shirt, sport, shorts], frame_issues=[])
    assert rules_outfit(inventory, "el", read_occasion("γυμναστήριο")).outfit == ["g1", "g3"]
    assert stylist.mismatch(shirt, read_occasion("γυμναστήριο")) == stylist.WEAR_MISS
    assert stylist.mismatch(shirt, read_occasion("κάτι άλλο")) == 0  # an occasion not understood marks none down


def test_only_pyjamas_for_going_out_is_said_honestly():
    inventory = Inventory(items=[garment("g1", "sleepwear", formality=1)], frame_issues=[])
    allowed = stylist.read_occasion("καφές")
    result = stylist.enforce(inventory, ["g1"], "Φόρεσε την πιτζάμα.", "el", allowed)
    assert result.outfit == []
    assert result.rationale == stylist.RATIONALES["all_home_only"]["el"]
    day = stylist.day_rules(result, inventory, None, "el", allowed)
    assert [gap.kind for gap in day.gaps] == [GapKind.MORE_FORMAL]


def test_at_home_pyjamas_are_fine():
    inventory = Inventory(items=[garment("g1", "sleepwear", formality=1)], frame_issues=[])
    allowed = stylist.read_occasion("μένω σπίτι")
    assert allowed.wear == Wear.HOME
    assert stylist.enforce(inventory, ["g1"], "Άνετα.", "el", allowed).outfit == ["g1"]


def test_an_occasion_not_understood_leaves_the_pyjamas_home():
    inventory = Inventory(items=[garment("g1", "sleepwear", formality=1)], frame_issues=[])
    for occasion in ("κάτι άσχετο", "γυμναστήριο"):
        assert stylist.wearable(inventory, stylist.read_occasion(occasion)).items == []


def test_new_kinds_take_their_place_in_an_outfit():
    # A sweater is a top that gets shorts and shoes; a jumpsuit is a one-piece and needs neither top nor bottom.
    inventory = Inventory(
        items=[garment("g1", "sweater"), garment("g2", "shorts"), garment("g3", "shoes"), garment("g4", "jumpsuit")],
        frame_issues=[],
    )
    assert enforce(inventory, ["g1"], "", "el", Occasion(2, 4)).outfit == ["g1", "g2", "g3"]
    assert enforce(inventory, ["g4"], "", "el", Occasion(2, 4)).outfit == ["g4", "g3"]


def test_an_accessory_is_never_the_outfit_nor_counted_for_the_occasion():
    from models import Recommendation

    inventory = Inventory(
        items=[garment("g1", "tie", formality=5), garment("g2", "hoodie", formality=1)], frame_issues=[]
    )
    assert rules_outfit(inventory, "el", Occasion(4, 5)).outfit == ["g2"]  # the hoodie, however formal the tie
    base = Recommendation(outfit=["g2", "g1"], rationale="", warnings=[])
    assert [gap.kind for gap in day_rules(base, inventory, None, "el", Occasion(4, 5)).gaps] == ["more_formal"]


def test_socks_and_underwear_are_never_the_outfit_itself():
    inventory = Inventory(
        items=[garment("g1", "socks", formality=2), garment("g2", "underwear", formality=1), garment("g3", "shirt")],
        frame_issues=[],
    )
    assert "g1" not in stylist.rules_outfit(inventory, "el", read_occasion("δουλειά")).outfit
    assert "socks" in stylist.ACCESSORIES and "underwear" in stylist.NEVER_PROPOSED


def test_socks_tights_and_gloves_never_count_for_the_occasion():
    from models import Recommendation

    inventory = Inventory(
        items=[garment("g1", "hoodie", formality=1), garment("g2", "tights", formality=5), garment("g3", "gloves")],
        frame_issues=[],
    )
    base = Recommendation(outfit=["g1", "g2", "g3"], rationale="", warnings=[])
    assert [gap.kind for gap in day_rules(base, inventory, None, "el", Occasion(4, 5)).gaps] == ["more_formal"]


def test_underwear_is_never_part_of_an_outfit():
    inventory = Inventory(
        items=[garment("g1", "shirt"), garment("g2", "jeans"), garment("g3", "underwear")], frame_issues=[]
    )
    assert enforce(inventory, ["g1", "g2", "g3"], "", "el", DEFAULT_OCCASION).outfit == ["g1", "g2"]
    only_underwear = Inventory(items=[garment("g1", "underwear")], frame_issues=[])
    assert rules_outfit(only_underwear, "el", DEFAULT_OCCASION).outfit == []


def test_a_sock_with_a_hole_is_left_out_and_said_so():
    socks = garment("g4", "socks", color="λευκό", family="white", damage="τρύπα στη φτέρνα")
    items = [garment("g1", "shirt"), garment("g2", "jeans"), garment("g3", "shoes"), socks]
    result = enforce(Inventory(items=items, frame_issues=[]), ["g1", "g2", "g3", "g4"], "Ταιριάζει.", "el", Occasion(2, 4))
    assert result.outfit == ["g1", "g2", "g3"]
    assert result.warnings == ["Άφησα έξω ένα ρούχο με φθορά: τρύπα στη φτέρνα."]


def test_a_damaged_garment_gives_way_to_its_twin_and_the_rationale_says_why():
    torn = garment("g1", "shirt", damage="σκίσιμο στον αγκώνα")
    items = [torn, garment("g2", "shirt"), garment("g3", "jeans")]
    result = enforce(Inventory(items=items, frame_issues=[]), ["g1", "g3"], "Ταιριάζει.", "el", Occasion(2, 4))
    assert result.outfit == ["g2", "g3"]
    assert result.rationale == stylist.RATIONALES["twin_damage"]["el"]
    assert result.warnings == []


def test_damage_weighs_more_than_a_stain():
    items = [garment("g1", "shirt", damage="τρύπα στο μανίκι"), garment("g2", "shirt", stain="possible")]
    items.append(garment("g3", "jeans"))
    result = enforce(Inventory(items=items, frame_issues=[]), ["g1", "g3"], "", "el", Occasion(2, 4))
    assert result.outfit == ["g2", "g3"]
    rules = rules_outfit(Inventory(items=items, frame_issues=[]), "el", Occasion(2, 4))
    assert rules.outfit == ["g2", "g3"]


def test_a_damaged_garment_with_none_to_take_its_place_is_never_proposed():
    items = [garment("g1", "shirt"), garment("g2", "jeans", color="μπλε", damage="σκίσιμο στο γόνατο")]
    result = enforce(Inventory(items=items, frame_issues=[]), ["g1", "g2"], "Ταιριάζει.", "el", Occasion(2, 4))
    assert result.outfit == ["g1"]
    assert result.warnings == ["Άφησα έξω ένα ρούχο με φθορά: σκίσιμο στο γόνατο."]


def test_a_flawed_garment_gives_way_to_another_for_the_same_place_that_suits_as_well():
    # The only shirt has a stain; a clean t-shirt of the same formality takes its place, a hoodie for home does not.
    items = [
        garment("g1", "shirt", stain="likely"),
        garment("g2", "tshirt", formality=3),
        garment("g3", "jeans"),
        garment("g4", "hoodie", formality=1),
    ]
    result = enforce(Inventory(items=items, frame_issues=[]), ["g1", "g3"], "Ταιριάζει.", "el", Occasion(3, 4))
    assert result.outfit == ["g2", "g3"]
    assert result.rationale == stylist.RATIONALES["other_stain"]["el"]
    torn = [garment("g1", "jeans", damage="τρύπα στο γόνατο"), garment("g2", "trousers"), garment("g3", "shirt")]
    swapped = enforce(Inventory(items=torn, frame_issues=[]), ["g3", "g1"], "Ταιριάζει.", "el", Occasion(2, 4))
    assert swapped.outfit == ["g3", "g2"] and swapped.warnings == []


def test_a_stained_garment_that_fits_less_well_is_kept_over_a_worse_fit():
    # A clean t-shirt for home only does not suit an office: the stained shirt stays, and the web says to clean it.
    items = [garment("g1", "shirt", stain="likely", formality=3), garment("g2", "tshirt", formality=1)]
    result = enforce(Inventory(items=items, frame_issues=[]), ["g1"], "Ταιριάζει.", "el", Occasion(3, 4))
    assert result.outfit == ["g1"]


def test_without_anything_to_wear_out_a_general_idea_is_said():
    from models import Recommendation

    torn = Inventory(items=[garment("g1", "shirt", damage="σκίσιμο"), garment("g2", "jeans", damage="τρύπα")], frame_issues=[])
    empty = rules_outfit(torn, "el", Occasion(3, 4))
    assert empty.outfit == [] and empty.rationale == stylist.RATIONALES["all_damaged"]["el"]
    day = day_rules(Recommendation(outfit=[], rationale="", warnings=[]), torn, None, "el", Occasion(3, 4))
    assert day.warnings == ["Θα ταίριαζε ένα πουκάμισο ή μια μπλούζα με υφασμάτινο παντελόνι."]
    assert stylist.idea(Occasion(1, 2, stylist.Wear.SPORT), "en") == "A tracksuit and trainers would suit it."

