"""Hard stylist rules (golden rule: in code, not prompts). Pure functions: no network, no model.

The model proposes an outfit (ai/recommend.py) with its own taste; these rules decide only what must hold:
- the owner's order for each place in the outfit (`_role`: a top for a top, a bottom for a bottom), `_standing`:
  a garment that suits the occasion (`suits`) and has no stain; only when there is none, one that suits it with
  the least stain (the web points at the stain after the outfit); only when none suits it, one with no stain,
  and the day's warnings say nothing suits. So a stained garment never goes out when a clean one suits the
  occasion, however well it would match, and one that does not suit it never goes out when one does (the
  owner's test: for the gym, of a stained white t-shirt, a brown t-shirt, jeans and shorts, the brown t-shirt
  and the shorts). The model's choice stays when nothing ranks higher;
- a damaged garment (a hole, a tear) is never proposed: it gives way to any undamaged one for its place, and with
  none it is left out, and said so here;
- a wrinkled garment gives way to its unwrinkled twin, which looks the same, and the rationale says why; one
  with no twin stays, and the web says it may need ironing;
- one garment per category, and a top gets a bottom, and shoes, when there are any;
- no clash: at most one patterned garment and one strong colour (neutrals and denim go with anything),
  fixed with another garment of the same category when one is free, said as a warning otherwise;
- clothes for home (sleepwear, or wear home alone) never go out of the house, whatever the model chose;
- underwear is never part of an outfit.
When a swap changes how the outfit looks, the model's rationale is replaced, so the user never hears about a
garment they are not wearing.
"""

import unicodedata
from typing import NamedTuple

from models import (
    Category,
    ColorFamily,
    Condition,
    Fabric,
    Gap,
    GapKind,
    Garment,
    Inventory,
    Lang,
    Pattern,
    Recommendation,
    StainLevel,
    Wear,
    Weather,
)


class Occasion(NamedTuple):
    """What the user named, as the rules see it: the formality occasion and the kind of occasion."""

    low: int
    high: int
    wear: Wear | None = None  # None: not understood, taken as going out


# Occasion words (accent-free, lowercase prefixes) → occasion. First match wins [PROVISIONAL].
OCCASIONS: list[tuple[tuple[str, ...], Occasion]] = [
    (
        ("γαμ", "κουμπαρ", "βαπτισ", "κηδει", "συνεντευξ", "wedding", "funeral", "interview", "gala"),
        Occasion(4, 5, Wear.FORMAL),
    ),
    (("δουλει", "γραφει", "συναντησ", "συσκεψ", "work", "office", "meeting"), Occasion(3, 4, Wear.WORK)),
    (
        ("εξοδ", "βραδ", "δειπν", "ραντεβου", "θεατρ", "παρτι", "dinner", "date", "night", "party", "theat"),
        Occasion(2, 4, Wear.EVENING),
    ),
    (("βολτ", "καφε", "ψωνι", "σχολ", "casual", "walk", "coffee", "shopping", "school"), Occasion(1, 3, Wear.CASUAL)),
    (("γυμναστ", "τρεξ", "προπονησ", "αθλησ", "gym", "run", "workout", "sport"), Occasion(1, 2, Wear.SPORT)),
    (("σπιτ", "υπν", "κοιμ", "home", "sleep", "bed", "lounge"), Occasion(1, 2, Wear.HOME)),
]
DEFAULT_OCCASION = Occasion(2, 4)
# A garment not meant for the kind of occasion ranks below one up to this many formality steps away.
WEAR_MISS = 3
# Kinds of garment always right for sport, and never, whatever kinds of occasion the model gave them [PROVISIONAL].
SPORTY = {Category.TSHIRT, Category.SHORTS, Category.LEGGINGS, Category.HOODIE}
NOT_FOR_SPORT = {Category.JEANS, Category.SHIRT, Category.BLAZER, Category.DRESS, Category.SKIRT}

# Weather rules [PROVISIONAL]: at or below this the evening needs a jacket; from this chance of rain, an umbrella.
COOL_EVENING_C = 17
RAIN_WARNING_PROB = 50

STAIN_RANK = {StainLevel.NONE: 0, StainLevel.POSSIBLE: 1, StainLevel.LIKELY: 2}
# A hole or a tear weighs more than any stain: a stain may wash out, a hole shows whatever the user does.
DAMAGE_RANK = 3
# Where each category goes in an outfit; the rest (a vest, "other") only when the model picks it.
TOPS = {Category.SHIRT, Category.TSHIRT, Category.SWEATER, Category.HOODIE}
BOTTOMS = {Category.TROUSERS, Category.JEANS, Category.SHORTS, Category.LEGGINGS, Category.SKIRT}
ONE_PIECES = {Category.DRESS, Category.JUMPSUIT}
# Worn over the outfit: what a cool evening asks for, and the ones that dress it up for a formal occasion.
WARM_LAYERS = {Category.CARDIGAN, Category.JACKET, Category.BLAZER, Category.COAT}
SMART_LAYERS = {Category.BLAZER, Category.CARDIGAN}
# Accessories, and socks and tights with them: never needed for an outfit, and never counted for its formality.
ACCESSORIES = {
    Category.TIE,
    Category.BELT,
    Category.SCARF,
    Category.HAT,
    Category.GLOVES,
    Category.BAG,
    Category.SOCKS,
    Category.TIGHTS,
}
# Worn under the outfit, never proposed as part of it, whatever the model chose.
NEVER_PROPOSED = {Category.UNDERWEAR}
# Colours that go with anything. Denim goes with anything too, whatever its shade (see _neutral). [PROVISIONAL]
NEUTRALS = {
    ColorFamily.BLACK,
    ColorFamily.WHITE,
    ColorFamily.GREY,
    ColorFamily.BEIGE,
    ColorFamily.BROWN,
    ColorFamily.NAVY,
}
PATTERNED = {Pattern.STRIPED, Pattern.CHECKED, Pattern.PRINTED}

# Why the model's rationale was replaced; the stain reasons are said first, being the ones that matter most.
RATIONALES: dict[str, dict[Lang, str]] = {
    "twin_stain": {
        "el": "Πήρα το ίδιο ρούχο χωρίς ορατό λεκέ.",
        "en": "I took the twin with no visible stain.",
    },
    "other_stain": {
        "el": "Άλλαξα ένα ρούχο με λεκέ με άλλο που ταιριάζει εξίσου.",
        "en": "I swapped a stained item for another that suits it as well.",
    },
    "twin_damage": {
        "el": "Πήρα το ίδιο ρούχο χωρίς φθορά.",
        "en": "I took the twin with no damage.",
    },
    "twin_wrinkled": {
        "el": "Πήρα το ίδιο ρούχο που δεν θέλει σιδέρωμα.",
        "en": "I took the twin that needs no ironing.",
    },
    "other_damage": {
        "el": "Άλλαξα ένα ρούχο με φθορά με άλλο που ταιριάζει εξίσου.",
        "en": "I swapped a damaged item for another that suits it as well.",
    },
    "clash": {
        "el": "Διάλεξα ρούχα που δένουν μεταξύ τους.",
        "en": "I chose items that go together.",
    },
    "home_only": {
        "el": "Άφησα στην άκρη τα ρούχα του σπιτιού.",
        "en": "I left the clothes for home aside.",
    },
    "all_home_only": {
        "el": "Βλέπω μόνο ρούχα για το σπίτι.",
        "en": "I only see clothes for home.",
    },
    "all_damaged": {
        "el": "Όλα τα ρούχα που βλέπω έχουν φθορά.",
        "en": "Every item I see is damaged.",
    },
    "occasion": {
        "el": "Διάλεξα ό,τι ταιριάζει καλύτερα εκεί που πας.",
        "en": "I chose what suits where you are going best.",
    },
    "flaw_occasion": {
        "el": "Άφησα ό,τι έχει λεκέ ή δεν ταιριάζει εκεί που πας.",
        "en": "I left out what has a stain or does not suit where you are going.",
    },
    "rules": {
        "el": "Διάλεξα ρούχα που ταιριάζουν, χωρίς ορατό λεκέ όπου γινόταν.",
        "en": "I chose items that go together, with no visible stain where possible.",
    },
}
CLASH_WARNINGS: dict[str, dict[Lang, str]] = {
    "patterns": {
        "el": "Δύο ρούχα με σχέδια μαζί: άλλαξε το ένα με μονόχρωμο.",
        "en": "Two patterns together: swap one for a plain item.",
    },
    "colors": {
        "el": "Δύο έντονα χρώματα μαζί: κράτα μόνο το ένα.",
        "en": "Two strong colours together: keep just one.",
    },
}


def _plain(text: str) -> str:
    decomposed = unicodedata.normalize("NFD", text.lower())
    return "".join(c for c in decomposed if not unicodedata.combining(c))


def read_occasion(text: str) -> Occasion:
    words = _plain(text).split()
    for prefixes, occasion in OCCASIONS:
        if any(word.startswith(prefixes) for word in words):
            return occasion
    return DEFAULT_OCCASION


def distance(garment: Garment, occasion: Occasion) -> int:
    return max(occasion.low - garment.formality, 0, garment.formality - occasion.high)


def suits(garment: Garment, occasion: Occasion) -> bool:
    """The garment suits the occasion. For sport by its kind first (a t-shirt, shorts, leggings or a hoodie always,
    jeans, a shirt, a blazer, a dress or a skirt never); otherwise by the kinds of occasion the model gave it, and
    without those, or for an occasion not understood, by its formality."""
    if occasion.wear == Wear.SPORT and garment.category in SPORTY | NOT_FOR_SPORT:
        return garment.category in SPORTY
    if occasion.wear and garment.wear:
        return occasion.wear in garment.wear
    return distance(garment, occasion) == 0


def mismatch(garment: Garment, occasion: Occasion) -> int:
    """How badly the garment fits the occasion, 0 best: its formality distance, plus WEAR_MISS when it does not
    suit it (`suits`)."""
    return distance(garment, occasion) + WEAR_MISS * (not suits(garment, occasion))


def home_only(garment: Garment) -> bool:
    return garment.category == Category.SLEEPWEAR or garment.wear == [Wear.HOME]


def wearable(inventory: Inventory, occasion: Occasion) -> Inventory:
    """The garments the occasion allows: for anything but staying home, the clothes for home are left out."""
    if occasion.wear == Wear.HOME:
        return inventory
    return inventory.model_copy(update={"items": [g for g in inventory.items if not home_only(g)]})


def _neutral(garment: Garment) -> bool:
    return garment.color_family in NEUTRALS or garment.fabric == Fabric.DENIM


def _wrinkled(garment: Garment) -> bool:
    return Condition.WRINKLED in garment.condition


def _look(garment: Garment) -> tuple:
    return (garment.category, garment.color_family, garment.pattern, garment.fabric, _plain(garment.color))


def _twins(a: Garment, b: Garment) -> bool:
    """They look the same: in the outfit the user would not tell them apart."""
    return _look(a) == _look(b)


def clashes(outfit: list[Garment]) -> list[str]:
    """What does not go together: two patterned garments, or two strong colours of different families."""
    found = []
    if sum(g.pattern in PATTERNED for g in outfit) > 1:
        found.append("patterns")
    if len({g.color_family for g in outfit if not _neutral(g)}) > 1:
        found.append("colors")
    return found


def _role(category: Category) -> set[Category]:
    """The categories that take the same place in an outfit: any top for a top, any bottom for a bottom."""
    return next((group for group in (TOPS, BOTTOMS, ONE_PIECES, WARM_LAYERS) if category in group), {category})


def _flaw(garment: Garment) -> int:
    """What speaks against wearing it as it is: damage first, then how likely a stain is."""
    return DAMAGE_RANK * bool(garment.damage) + STAIN_RANK[garment.stain.level]


def _standing(garment: Garment, occasion: Occasion) -> int:
    """The owner's order for a place in the outfit, 0 best: suits the occasion with no stain, suits it with a stain
    (a stain can be removed, the occasion stays), no stain but does not suit it, neither."""
    return 2 * (not suits(garment, occasion)) + (garment.stain.level != StainLevel.NONE)


def _pick(candidates: list[Garment], outfit: list[Garment], occasion: Occasion) -> Garment:
    """The candidate that fits best next to `outfit`: the owner's order (`_standing`), then the closest formality,
    the least stain, fewest clashes, not wrinkled. Ties keep inventory order."""
    return min(
        candidates,
        key=lambda g: (
            _standing(g, occasion),
            distance(g, occasion),
            _flaw(g),
            len(clashes([*outfit, g])),
            _wrinkled(g),
        ),
    )


def _complete(outfit: list[Garment], inventory: Inventory, occasion: Occasion) -> list[Garment]:
    """A top gets a bottom (and a bottom a top) unless there is a one-piece, and shoes that suit the occasion go on
    when there are any."""
    outfit = list(outfit)

    def free(categories: set[Category]) -> list[Garment]:
        return [g for g in inventory.items if g.category in categories and g not in outfit and not g.damage]

    has = {g.category for g in outfit}
    if not has & ONE_PIECES:
        for present, missing in ((TOPS, BOTTOMS), (BOTTOMS, TOPS)):
            if has & present and not has & missing and free(missing):
                outfit.append(_pick(free(missing), outfit, occasion))
                has.add(outfit[-1].category)
    shoes = [g for g in free({Category.SHOES}) if suits(g, occasion)]
    if outfit and Category.SHOES not in has and shoes:
        outfit.append(_pick(shoes, outfit, occasion))
    return outfit


def _unclash(outfit: list[Garment], inventory: Inventory, occasion: Occasion) -> tuple[list[Garment], bool]:
    """Swaps garments for others of the same category, never lower in the owner's order nor more flawed, while
    that removes a clash."""
    repaired = False
    while clashes(outfit):
        best: tuple[tuple, list[Garment]] | None = None
        for i, garment in enumerate(outfit):
            for other in inventory.items:
                if other.category != garment.category or other in outfit:
                    continue
                if _standing(other, occasion) > _standing(garment, occasion) or _flaw(other) > _flaw(garment):
                    continue
                trial = [*outfit[:i], other, *outfit[i + 1 :]]
                key = (len(clashes(trial)), _standing(other, occasion), _flaw(other), mismatch(other, occasion), _wrinkled(other))
                if key[0] < len(clashes(outfit)) and (best is None or key < best[0]):
                    best = (key, trial)
        if best is None:
            break
        outfit, repaired = best[1], True
    return outfit, repaired


def left_out_warning(garment: Garment, lang: Lang) -> str:
    """A damaged garment the rules left out of the outfit, with none to take its place."""
    if lang == "el":
        return f"Άφησα έξω ένα ρούχο με φθορά: {garment.damage}."
    return f"I left out an item with damage: {garment.damage}."


def _finish(outfit: list[Garment], rationale: str, lang: Lang, left_out: tuple[Garment, ...] = ()) -> Recommendation:
    warnings = [left_out_warning(g, lang) for g in left_out]
    warnings += [CLASH_WARNINGS[kind][lang] for kind in clashes(outfit)]
    return Recommendation(outfit=[g.id for g in outfit], rationale=rationale, warnings=warnings)


def enforce(
    inventory: Inventory, proposal: list[str], rationale: str, lang: Lang, occasion: Occasion
) -> Recommendation:
    """Applies the hard rules to the model's proposal (see the module docstring)."""
    usable = wearable(inventory, occasion)
    by_id = {g.id: g for g in usable.items if g.category not in NEVER_PROPOSED}
    left_home = any(g.id in proposal and g not in usable.items for g in inventory.items)
    outfit: list[Garment] = []
    reasons: list[str] = []
    for garment in (by_id[i] for i in dict.fromkeys(proposal) if i in by_id):
        if any(g.category == garment.category for g in outfit):
            continue  # one garment per category
        taken = {g.category for g in outfit}
        # Its place in the outfit, undamaged: the model's choice stays unless one ranks higher in the owner's order.
        place = [g for g in by_id.values() if g.category in _role(garment.category) and g.category not in taken and not g.damage]
        best = min((_standing(g, occasion) for g in place), default=None)
        choice = garment
        if best is not None and (garment.damage or best < _standing(garment, occasion)):
            better = [g for g in place if _standing(g, occasion) == best]
            twins = [g for g in better if _twins(g, garment)]
            choice = twins[0] if twins else _pick(better, outfit, occasion)
            reasons.append(_swap_reason(garment, choice, bool(twins), occasion))
        elif _wrinkled(garment):
            smooth = [g for g in place if _twins(g, garment) and not _wrinkled(g) and g.stain == garment.stain]
            if smooth:
                choice = smooth[0]
                reasons.append("twin_wrinkled")
        outfit.append(choice)
    outfit, repaired = _unclash(_complete(outfit, usable, occasion), usable, occasion)
    # A damaged garment never goes out: with none to take its place, it stays out and the user hears why.
    left_out = tuple(g for g in outfit if g.damage)
    outfit = [g for g in outfit if g not in left_out]
    if not outfit:
        return rules_outfit(inventory, lang, occasion)  # nothing the model chose can go out
    # Both a flaw and the occasion changed the model's choice: one sentence says both.
    reason = "flaw_occasion" if "occasion" in reasons and set(reasons) - {"occasion", "twin_wrinkled"} else None
    reason = reason or next(iter(reasons), None) or ("home_only" if left_home else None) or ("clash" if repaired else None)
    return _finish(outfit, RATIONALES[reason][lang] if reason else rationale, lang, left_out)


def _swap_reason(was: Garment, now: Garment, twin: bool, occasion: Occasion) -> str:
    """Why `was` gave way to `now`: damage, the occasion, or a stain; `twin` when they look the same."""
    if was.damage:
        return "twin_damage" if twin else "other_damage"
    if not suits(was, occasion) and suits(now, occasion):
        return "occasion"
    return "twin_stain" if twin else "other_stain"


def rules_outfit(inventory: Inventory, lang: Lang, occasion: Occasion) -> Recommendation:
    """Outfit without the model, used when the model fails: the top and bottom (or one-piece) that go together
    best, then shoes, and a blazer or cardigan for a formal occasion. Nothing, said so, when all is for home."""
    if inventory.items and not wearable(inventory, occasion).items:
        return _finish([], RATIONALES["all_home_only"][lang], lang)
    usable = wearable(inventory, occasion).items
    if usable and all(g.damage for g in usable):
        return _finish([], RATIONALES["all_damaged"][lang], lang)
    # A damaged garment is never proposed.
    items = [g for g in usable if g.category not in NEVER_PROPOSED and not g.damage]
    inventory = inventory.model_copy(update={"items": items})

    def of(categories: set[Category]) -> list[Garment]:
        return [g for g in inventory.items if g.category in categories]

    bases = [[top, bottom] for top in of(TOPS) for bottom in of(BOTTOMS)]
    bases += [[piece] for piece in of(ONE_PIECES)]
    if not bases:
        # One garment then, and an accessory only when there is nothing else.
        bases = [[g] for g in inventory.items if g.category not in ACCESSORIES] or [[g] for g in inventory.items]
    if not bases:
        return _finish([], RATIONALES["rules"][lang], lang)
    outfit = min(
        bases,
        key=lambda o: (
            sum(_standing(g, occasion) for g in o),
            sum(distance(g, occasion) for g in o),
            sum(_flaw(g) for g in o),
            len(clashes(o)),
            sum(_wrinkled(g) for g in o),
        ),
    )
    for extra, wanted in (({Category.SHOES}, True), (SMART_LAYERS, occasion.low >= 3)):
        candidates = [g for g in of(extra) if g not in outfit and suits(g, occasion)]
        if wanted and candidates:
            outfit = [*outfit, _pick(candidates, outfit, occasion)]
    return _finish(outfit, RATIONALES["rules"][lang], lang)


def idea(occasion: Occasion, lang: Lang) -> str:
    """What usually suits the occasion, as a general idea when the user's clothes cannot cover it."""
    if occasion.wear == Wear.SPORT:
        return "Θα ταίριαζε μια φόρμα με αθλητικά." if lang == "el" else "A tracksuit and trainers would suit it."
    if occasion.low >= 4:
        return (
            "Θα ταίριαζε ένα πουκάμισο με σακάκι, ή ένα φόρεμα."
            if lang == "el"
            else "A shirt with a blazer, or a dress, would suit it."
        )
    if occasion.low >= 3:
        return (
            "Θα ταίριαζε ένα πουκάμισο ή μια μπλούζα με υφασμάτινο παντελόνι."
            if lang == "el"
            else "A shirt or a top with smart trousers would suit it."
        )
    return "Θα ταίριαζε ένα τζιν με μια μπλούζα." if lang == "el" else "Jeans and a top would suit it."


def _gap_warning(kind: GapKind, lang: Lang, occasion: Occasion) -> str:
    el = {
        GapKind.MORE_FORMAL: "Δεν βλέπω κάτι πιο επίσημο.",
        GapKind.MORE_CASUAL: "Δεν βλέπω κάτι πιο άνετο.",
    }
    en = {
        GapKind.MORE_FORMAL: "I see nothing more formal.",
        GapKind.MORE_CASUAL: "I see nothing more relaxed.",
    }
    return f"{(el if lang == 'el' else en)[kind]} {idea(occasion, lang)}"


def day_rules(
    result: Recommendation, inventory: Inventory, weather: Weather | None, lang: Lang, occasion: Occasion
) -> Recommendation:
    """The whole day on top of any outfit: something warm to wear on top for a cool evening when one is free, an
    umbrella for likely rain, and what the clothes could not cover (`gaps`: the occasion's formality, warmth,
    rain, a stain), each also said as a warning. Attaches the forecast so the voice can say it."""
    by_id = {g.id: g for g in inventory.items}
    outfit = [by_id[i] for i in result.outfit if i in by_id]
    warnings = list(result.warnings)
    gaps: list[Gap] = []

    # The occasion: a main piece (no shoes, no accessories) that does not suit it means nothing that suits it was
    # there; and no outfit from clothes that were all for home means something to wear out is missing (the
    # rationale says so, no warning).
    main = [g for g in outfit if g.category != Category.SHOES and g.category not in ACCESSORIES]
    if not outfit and inventory.items:
        # Nothing to wear out (all for home, or all damaged): a general idea of what would suit the occasion.
        if not wearable(inventory, occasion).items:
            gaps.append(Gap(kind=GapKind.MORE_FORMAL))
        warnings.append(idea(occasion, lang))
    misfits = [g for g in main if not suits(g, occasion)]
    if misfits:
        kind = GapKind.MORE_FORMAL if all(g.formality < occasion.low for g in misfits) else GapKind.MORE_CASUAL
        gaps.append(Gap(kind=kind))
        warnings.append(_gap_warning(kind, lang, occasion))

    if weather is not None:
        coldest = min(weather.evening_c, weather.min_c)
        has_layer = any(g.category in WARM_LAYERS for g in outfit)
        layers = [g for g in wearable(inventory, occasion).items if g.category in WARM_LAYERS and g not in outfit]
        if coldest <= COOL_EVENING_C and not has_layer and layers:
            layer = _pick(layers, outfit, occasion)
            outfit.append(layer)
            # The outfit, said just before this, names it with its own word: a coat, a blazer, a cardigan.
            warnings.append(
                f"Θα πέσει στους {coldest} βαθμούς: πρόσθεσα κάτι ζεστό."
                if lang == "el"
                else f"Down to {coldest} degrees: I added something warm."
            )
        elif coldest <= COOL_EVENING_C and not has_layer:
            gaps.append(Gap(kind=GapKind.WARM_LAYER))
            warnings.append(
                f"Θα πέσει στους {coldest} βαθμούς και δεν βλέπω πανωφόρι."
                if lang == "el"
                else f"Down to {coldest} degrees and I see no jacket."
            )
        if weather.rain_prob >= RAIN_WARNING_PROB:
            gaps.append(Gap(kind=GapKind.RAIN))
            warnings.append(
                "Ίσως βρέξει: πάρε ομπρέλα."
                if lang == "el"
                else "It may rain: take an umbrella."
            )

    # A stained item still in the outfit had no unstained twin (enforce and rules_outfit prefer one).
    gaps += [Gap(kind=GapKind.UNSTAINED, category=g.category) for g in outfit if g.stain.level != StainLevel.NONE]
    return Recommendation(
        outfit=[g.id for g in outfit], rationale=result.rationale, warnings=warnings, weather=weather, gaps=gaps
    )
