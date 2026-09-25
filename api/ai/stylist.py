"""Hard stylist rules (golden rule: in code, not prompts). Pure functions: no network, no model."""

import unicodedata

from models import Category, Condition, Gap, GapKind, Garment, Inventory, Lang, Recommendation, StainLevel, Weather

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
TOPS = {Category.SHIRT, Category.TSHIRT}
BOTTOMS = {Category.TROUSERS, Category.JEANS, Category.SKIRT}

STAIN_SWAP_RATIONALE: dict[Lang, str] = {
    "el": "Από δύο παρόμοια ρούχα διάλεξα αυτό χωρίς ορατό λεκέ.",
    "en": "Of two similar items I chose the one with no visible stain.",
}
RULES_RATIONALE: dict[Lang, str] = {
    "el": "Διάλεξα ρούχα που ταιριάζουν στην περίσταση, χωρίς ορατό λεκέ όπου γινόταν.",
    "en": "I chose items that suit the occasion, with no visible stain where possible.",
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


def _best(candidates: list[Garment], allowed: FormalityRange, like: Garment | None = None) -> Garment:
    """Lowest stain first, then closest formality, then not wrinkled (an identical twin that needs no ironing
    wins), then the same color as `like`. Ties keep list order. Inside out does not count: it is fixed by hand."""
    return min(
        candidates,
        key=lambda g: (
            STAIN_RANK[g.stain.level],
            _distance(g, allowed),
            Condition.WRINKLED in g.condition,
            0 if like is None or _plain(g.color) == _plain(like.color) else 1,
        ),
    )


def stain_warning(garment: Garment, lang: Lang) -> str:
    likely = garment.stain.level == StainLevel.LIKELY
    where = f": {garment.stain.location}" if garment.stain.location else ""
    if lang == "el":
        return f"Προσοχή, {'λεκές' if likely else 'πιθανός λεκές'} στο ρούχο χρώματος {garment.color}{where}."
    return f"Note: {'a stain' if likely else 'a possible stain'} on the {garment.color} item{where}."


def _finish(outfit: list[Garment], rationale: str, lang: Lang) -> Recommendation:
    warnings = [stain_warning(g, lang) for g in outfit if g.stain.level != StainLevel.NONE]
    return Recommendation(outfit=[g.id for g in outfit], rationale=rationale, warnings=warnings)


def enforce(
    inventory: Inventory, proposal: list[str], rationale: str, lang: Lang, allowed: FormalityRange
) -> Recommendation:
    """Applies the hard rules to the model's proposal: known ids only, and no stained item when an
    unstained one of the same category is free."""
    by_id = {g.id: g for g in inventory.items}
    outfit: list[Garment] = []
    swapped_for_stain = False
    for garment in (by_id[i] for i in dict.fromkeys(proposal) if i in by_id):
        free = [g for g in inventory.items if g.category == garment.category and g not in outfit]
        choice = _best([garment, *(g for g in free if g is not garment)], allowed, like=garment)
        if STAIN_RANK[choice.stain.level] < STAIN_RANK[garment.stain.level]:
            swapped_for_stain = True
        if choice not in outfit:
            outfit.append(choice)
    return _finish(outfit, STAIN_SWAP_RATIONALE[lang] if swapped_for_stain else rationale, lang)


def rules_outfit(inventory: Inventory, lang: Lang, allowed: FormalityRange) -> Recommendation:
    """Outfit without the model, used when the model fails: top + bottom (or a dress), shoes, and a
    jacket for formal occasions."""
    def of(categories: set[Category]) -> list[Garment]:
        return [g for g in inventory.items if g.category in categories]

    tops, bottoms, dresses = of(TOPS), of(BOTTOMS), of({Category.DRESS})
    if tops and bottoms:
        outfit = [_best(tops, allowed), _best(bottoms, allowed)]
    elif dresses:
        outfit = [_best(dresses, allowed)]
    else:
        outfit = [_best(list(inventory.items), allowed)] if inventory.items else []
    for extra, wanted in ((Category.SHOES, True), (Category.JACKET, allowed[0] >= 3)):
        candidates = [g for g in of({extra}) if g not in outfit]
        if wanted and candidates:
            outfit.append(_best(candidates, allowed))
    return _finish(outfit, RULES_RATIONALE[lang], lang)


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
    """The whole day on top of any outfit: a jacket for a cool evening when one is free, an umbrella for likely
    rain, and what the clothes could not cover (`gaps`: the occasion's formality, warmth, rain, a stain), each
    also said as a warning. Attaches the forecast so the voice can say it."""
    by_id = {g.id: g for g in inventory.items}
    outfit = [by_id[i] for i in result.outfit if i in by_id]
    warnings = list(result.warnings)
    gaps: list[Gap] = []

    # The occasion: the main pieces (not shoes) all outside the allowed formality means nothing closer was there.
    main = [g for g in outfit if g.category != Category.SHOES]
    if main and all(_distance(g, allowed) > 0 for g in main):
        kind = GapKind.MORE_FORMAL if all(g.formality < allowed[0] for g in main) else GapKind.MORE_CASUAL
        gaps.append(Gap(kind=kind))
        warnings.append(_gap_warning(kind, lang))

    if weather is not None:
        coldest = min(weather.evening_c, weather.min_c)
        has_jacket = any(g.category == Category.JACKET for g in outfit)
        jackets = [g for g in inventory.items if g.category == Category.JACKET and g not in outfit]
        if coldest <= COOL_EVENING_C and not has_jacket and jackets:
            jacket = _best(jackets, allowed)
            outfit.append(jacket)
            warnings.append(
                f"Θα πέσει στους {coldest} βαθμούς, γι' αυτό πρόσθεσα και τη ζακέτα σου, τη {jacket.color}."
                if lang == "el"
                else f"It will drop to {coldest} degrees, so I added your {jacket.color} jacket."
            )
            if jacket.stain.level != StainLevel.NONE:
                warnings.append(stain_warning(jacket, lang))
        elif coldest <= COOL_EVENING_C and not has_jacket:
            gaps.append(Gap(kind=GapKind.WARM_LAYER, category=Category.JACKET))
            warnings.append(
                f"Θα πέσει στους {coldest} βαθμούς και δεν βλέπω ζακέτα: πάρε κάτι ζεστό μαζί σου."
                if lang == "el"
                else f"It will drop to {coldest} degrees and I see no jacket: take something warm with you."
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
