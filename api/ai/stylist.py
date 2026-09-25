"""Hard stylist rules (golden rule: in code, not prompts). Pure functions: no network, no model.

The model proposes an outfit (ai/recommend.py) with its own taste; these rules decide only what must hold:
- a stained garment gives way to an unstained one of the same category (a warning when there is none);
- a wrinkled garment gives way to its unwrinkled twin, which looks the same;
- one garment per category, and a top gets a bottom, and shoes, when there are any;
- no clash: at most one patterned garment and one strong colour (neutrals and denim go with anything),
  fixed with another garment of the same category when one is free, said as a warning otherwise.
Formality alone never overrules the model's choice. When a swap changes how the outfit looks, the model's
rationale is replaced, so the user never hears about a garment they are not wearing.
"""

import unicodedata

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
    StainSide,
    Weather,
)

FormalityRange = tuple[int, int]

# Occasion words (accent-free, lowercase prefixes) → allowed formality. First match wins [PROVISIONAL].
OCCASIONS: list[tuple[tuple[str, ...], FormalityRange]] = [
    (("γαμ", "κουμπαρ", "βαπτισ", "κηδει", "συνεντευξ", "wedding", "funeral", "interview", "gala"), (4, 5)),
    (("δουλει", "γραφει", "συναντησ", "συσκεψ", "work", "office", "meeting"), (3, 4)),
    (("εξοδ", "βραδ", "δειπν", "ραντεβου", "θεατρ", "παρτι", "dinner", "date", "night", "party", "theat"), (2, 4)),
    (("βολτ", "καφε", "ψωνι", "σπιτ", "σχολ", "casual", "walk", "coffee", "shopping", "home", "school"), (1, 3)),
    (("γυμναστ", "τρεξ", "προπονησ", "αθλησ", "gym", "run", "workout", "sport"), (1, 2)),
]
DEFAULT_RANGE: FormalityRange = (2, 4)

# Weather rules [PROVISIONAL]: at or below this the evening needs a jacket; from this chance of rain, an umbrella.
COOL_EVENING_C = 17
RAIN_WARNING_PROB = 50

STAIN_RANK = {StainLevel.NONE: 0, StainLevel.POSSIBLE: 1, StainLevel.LIKELY: 2}
# Where each category goes in an outfit; the rest (a vest, "other") only when the model picks it.
TOPS = {Category.SHIRT, Category.TSHIRT, Category.SWEATER, Category.HOODIE}
BOTTOMS = {Category.TROUSERS, Category.JEANS, Category.SHORTS, Category.LEGGINGS, Category.SKIRT}
ONE_PIECES = {Category.DRESS, Category.JUMPSUIT}
# Worn over the outfit: what a cool evening asks for, and the ones that dress it up for a formal occasion.
WARM_LAYERS = {Category.CARDIGAN, Category.JACKET, Category.BLAZER, Category.COAT}
SMART_LAYERS = {Category.BLAZER, Category.CARDIGAN}
# Never needed for an outfit, and never counted for its formality.
ACCESSORIES = {Category.TIE, Category.BELT, Category.SCARF, Category.HAT, Category.BAG}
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
        "el": "Από δύο παρόμοια ρούχα διάλεξα αυτό χωρίς ορατό λεκέ.",
        "en": "Of two similar items I chose the one with no visible stain.",
    },
    "other_stain": {
        "el": "Ένα ρούχο που είχα διαλέξει έχει λεκέ, οπότε το άλλαξα με άλλο της ίδιας κατηγορίας.",
        "en": "One item I had picked has a stain, so I swapped it for another of the same kind.",
    },
    "clash": {
        "el": "Διάλεξα ρούχα που ταιριάζουν στην περίσταση και δένουν μεταξύ τους στα χρώματα και τα σχέδια.",
        "en": "I chose items that suit the occasion and go together in colour and pattern.",
    },
    "rules": {
        "el": "Διάλεξα ρούχα που ταιριάζουν στην περίσταση και μεταξύ τους, χωρίς ορατό λεκέ όπου γινόταν.",
        "en": "I chose items that suit the occasion and each other, with no visible stain where possible.",
    },
}
CLASH_WARNINGS: dict[str, dict[Lang, str]] = {
    "patterns": {
        "el": "Έχει δύο ρούχα με σχέδια μαζί: αν θες πιο ήρεμο σύνολο, άλλαξε το ένα με μονόχρωμο.",
        "en": "Two patterned items together: for a calmer look, swap one for a plain one.",
    },
    "colors": {
        "el": "Έχει δύο έντονα χρώματα μαζί: αν θες πιο ήρεμο σύνολο, κράτα μόνο το ένα.",
        "en": "Two strong colours together: for a calmer look, keep just one.",
    },
}


def _plain(text: str) -> str:
    decomposed = unicodedata.normalize("NFD", text.lower())
    return "".join(c for c in decomposed if not unicodedata.combining(c))


def formality_range(occasion: str) -> FormalityRange:
    words = _plain(occasion).split()
    for prefixes, allowed in OCCASIONS:
        if any(word.startswith(prefixes) for word in words):
            return allowed
    return DEFAULT_RANGE


def _distance(garment: Garment, allowed: FormalityRange) -> int:
    low, high = allowed
    return max(low - garment.formality, 0, garment.formality - high)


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


def _pick(candidates: list[Garment], outfit: list[Garment], allowed: FormalityRange) -> Garment:
    """The candidate that fits best next to `outfit`: least stain, fewest clashes, closest formality, not
    wrinkled. Ties keep inventory order."""
    return min(
        candidates,
        key=lambda g: (STAIN_RANK[g.stain.level], len(clashes([*outfit, g])), _distance(g, allowed), _wrinkled(g)),
    )


def _complete(outfit: list[Garment], inventory: Inventory, allowed: FormalityRange) -> list[Garment]:
    """A top gets a bottom (and a bottom a top) unless there is a one-piece, and shoes go on when there are any."""
    outfit = list(outfit)

    def free(categories: set[Category]) -> list[Garment]:
        return [g for g in inventory.items if g.category in categories and g not in outfit]

    has = {g.category for g in outfit}
    if not has & ONE_PIECES:
        for present, missing in ((TOPS, BOTTOMS), (BOTTOMS, TOPS)):
            if has & present and not has & missing and free(missing):
                outfit.append(_pick(free(missing), outfit, allowed))
                has.add(outfit[-1].category)
    if outfit and Category.SHOES not in has and free({Category.SHOES}):
        outfit.append(_pick(free({Category.SHOES}), outfit, allowed))
    return outfit


def _unclash(outfit: list[Garment], inventory: Inventory, allowed: FormalityRange) -> tuple[list[Garment], bool]:
    """Swaps garments for others of the same category, never more stained, while that removes a clash."""
    repaired = False
    while clashes(outfit):
        best: tuple[tuple, list[Garment]] | None = None
        for i, garment in enumerate(outfit):
            for other in inventory.items:
                if other.category != garment.category or other in outfit:
                    continue
                if STAIN_RANK[other.stain.level] > STAIN_RANK[garment.stain.level]:
                    continue
                trial = [*outfit[:i], other, *outfit[i + 1 :]]
                key = (len(clashes(trial)), STAIN_RANK[other.stain.level], _distance(other, allowed), _wrinkled(other))
                if key[0] < len(clashes(outfit)) and (best is None or key < best[0]):
                    best = (key, trial)
        if best is None:
            break
        outfit, repaired = best[1], True
    return outfit, repaired


def stain_warning(garment: Garment, lang: Lang) -> str:
    likely = garment.stain.level == StainLevel.LIKELY
    where = f": {garment.stain.location}" if garment.stain.location else ""
    back = garment.stain.side == StainSide.BACK
    if lang == "el":
        on = "στην πίσω πλευρά του ρούχου" if back else "στο ρούχο"
        return f"Προσοχή, {'λεκές' if likely else 'πιθανός λεκές'} {on} χρώματος {garment.color}{where}."
    on = "on the back of the" if back else "on the"
    return f"Note: {'a stain' if likely else 'a possible stain'} {on} {garment.color} item{where}."


def _finish(outfit: list[Garment], rationale: str, lang: Lang) -> Recommendation:
    warnings = [stain_warning(g, lang) for g in outfit if g.stain.level != StainLevel.NONE]
    warnings += [CLASH_WARNINGS[kind][lang] for kind in clashes(outfit)]
    return Recommendation(outfit=[g.id for g in outfit], rationale=rationale, warnings=warnings)


def enforce(
    inventory: Inventory, proposal: list[str], rationale: str, lang: Lang, allowed: FormalityRange
) -> Recommendation:
    """Applies the hard rules to the model's proposal (see the module docstring)."""
    by_id = {g.id: g for g in inventory.items}
    outfit: list[Garment] = []
    reason: str | None = None
    for garment in (by_id[i] for i in dict.fromkeys(proposal) if i in by_id):
        if any(g.category == garment.category for g in outfit):
            continue  # one garment per category
        free = [g for g in inventory.items if g.category == garment.category and g is not garment and g not in outfit]
        choice = garment
        cleaner = [g for g in free if STAIN_RANK[g.stain.level] < STAIN_RANK[garment.stain.level]]
        if cleaner:
            twins = [g for g in cleaner if _twins(g, garment)]
            choice = twins[0] if twins else _pick(cleaner, outfit, allowed)
            reason = reason or ("twin_stain" if twins else "other_stain")
        elif _wrinkled(garment):
            smooth = [g for g in free if _twins(g, garment) and not _wrinkled(g) and g.stain == garment.stain]
            choice = smooth[0] if smooth else garment
        outfit.append(choice)
    outfit, repaired = _unclash(_complete(outfit, inventory, allowed), inventory, allowed)
    if repaired and reason is None:
        reason = "clash"
    return _finish(outfit, RATIONALES[reason][lang] if reason else rationale, lang)


def rules_outfit(inventory: Inventory, lang: Lang, allowed: FormalityRange) -> Recommendation:
    """Outfit without the model, used when the model fails: the top and bottom (or one-piece) that go together
    best, then shoes, and a blazer or cardigan for a formal occasion."""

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
            sum(STAIN_RANK[g.stain.level] for g in o),
            len(clashes(o)),
            sum(_distance(g, allowed) for g in o),
            sum(_wrinkled(g) for g in o),
        ),
    )
    for extra, wanted in (({Category.SHOES}, True), (SMART_LAYERS, allowed[0] >= 3)):
        candidates = [g for g in of(extra) if g not in outfit]
        if wanted and candidates:
            outfit = [*outfit, _pick(candidates, outfit, allowed)]
    return _finish(outfit, RATIONALES["rules"][lang], lang)


def _gap_warning(kind: GapKind, lang: Lang) -> str:
    el = {
        GapKind.MORE_FORMAL: "Για την περίσταση δεν βλέπω κάτι πιο επίσημο: διάλεξα τα πιο κοντινά.",
        GapKind.MORE_CASUAL: "Για την περίσταση δεν βλέπω κάτι πιο άνετο: διάλεξα τα πιο κοντινά.",
    }
    en = {
        GapKind.MORE_FORMAL: "I see nothing more formal for the occasion: I chose the closest items.",
        GapKind.MORE_CASUAL: "I see nothing more relaxed for the occasion: I chose the closest items.",
    }
    return (el if lang == "el" else en)[kind]


def day_rules(
    result: Recommendation, inventory: Inventory, weather: Weather | None, lang: Lang, allowed: FormalityRange
) -> Recommendation:
    """The whole day on top of any outfit: something warm to wear on top for a cool evening when one is free, an
    umbrella for likely rain, and what the clothes could not cover (`gaps`: the occasion's formality, warmth,
    rain, a stain), each also said as a warning. Attaches the forecast so the voice can say it."""
    by_id = {g.id: g for g in inventory.items}
    outfit = [by_id[i] for i in result.outfit if i in by_id]
    warnings = list(result.warnings)
    gaps: list[Gap] = []

    # The occasion: when every main piece (no shoes, no accessories) is outside the range, nothing closer was there.
    main = [g for g in outfit if g.category != Category.SHOES and g.category not in ACCESSORIES]
    if main and all(_distance(g, allowed) > 0 for g in main):
        kind = GapKind.MORE_FORMAL if all(g.formality < allowed[0] for g in main) else GapKind.MORE_CASUAL
        gaps.append(Gap(kind=kind))
        warnings.append(_gap_warning(kind, lang))

    if weather is not None:
        coldest = min(weather.evening_c, weather.min_c)
        has_layer = any(g.category in WARM_LAYERS for g in outfit)
        layers = [g for g in inventory.items if g.category in WARM_LAYERS and g not in outfit]
        if coldest <= COOL_EVENING_C and not has_layer and layers:
            layer = _pick(layers, outfit, allowed)
            outfit.append(layer)
            # The outfit, said just before this, names it with its own word: a coat, a blazer, a cardigan.
            warnings.append(
                f"Θα πέσει στους {coldest} βαθμούς, γι' αυτό πρόσθεσα και κάτι ζεστό να φορέσεις από πάνω."
                if lang == "el"
                else f"It will drop to {coldest} degrees, so I added something warm to wear on top."
            )
            if layer.stain.level != StainLevel.NONE:
                warnings.append(stain_warning(layer, lang))
        elif coldest <= COOL_EVENING_C and not has_layer:
            gaps.append(Gap(kind=GapKind.WARM_LAYER))
            warnings.append(
                f"Θα πέσει στους {coldest} βαθμούς και δεν βλέπω πανωφόρι: πάρε κάτι ζεστό μαζί σου."
                if lang == "el"
                else f"It will drop to {coldest} degrees and I see no jacket or coat: take something warm with you."
            )
        if weather.rain_prob >= RAIN_WARNING_PROB:
            gaps.append(Gap(kind=GapKind.RAIN))
            warnings.append(
                f"Πιθανότητα βροχής {weather.rain_prob} τοις εκατό: πάρε και ομπρέλα."
                if lang == "el"
                else f"{weather.rain_prob} percent chance of rain: take an umbrella."
            )

    # A stained item still in the outfit had no unstained twin (enforce and rules_outfit prefer one).
    gaps += [Gap(kind=GapKind.UNSTAINED, category=g.category) for g in outfit if g.stain.level != StainLevel.NONE]
    return Recommendation(
        outfit=[g.id for g in outfit], rationale=result.rationale, warnings=warnings, weather=weather, gaps=gaps
    )
