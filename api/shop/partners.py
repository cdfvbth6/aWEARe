"""POST /api/shop: offers from partner stores for what the user's clothes could not cover (Step 4, B2B).

Pure rules over `catalog.json`, no model and no network. Never part of choosing the outfit: the web asks only
after the outfit is done and only when the user says so. Ranked by price, never by what a partner pays
[PROVISIONAL].
"""

from pathlib import Path

from pydantic import BaseModel

from models import Category, Gap, GapKind, Lang, Offer, ShopRequest, ShopSuggestions

CATALOG = Path(__file__).resolve().parent / "catalog.json"
# One offer per gap, and a short list: each one is spoken.
MAX_OFFERS = 3


class Text(BaseModel):
    el: str
    en: str

    def say(self, lang: Lang) -> str:
        return getattr(self, lang)


class CatalogOffer(BaseModel):
    partner: str
    name: Text
    color: Text | None
    category: Category | None
    price_eur: float
    fits: list[GapKind]
    url: str | None = None


class Catalog(BaseModel):
    demo: bool
    partners: dict[str, Text]
    offers: list[CatalogOffer]


def load_catalog() -> Catalog:
    """Validated at startup, like the fixtures: a broken catalog fails the deploy, not a user's request."""
    catalog = Catalog.model_validate_json(CATALOG.read_text(encoding="utf-8"))
    unknown = {offer.partner for offer in catalog.offers} - set(catalog.partners)
    assert not unknown, f"offers from unknown partners: {unknown}"
    return catalog


def _fits(offer: CatalogOffer, gap: Gap) -> bool:
    if gap.kind == GapKind.MISSING:  # never seen in the user's clothes: any offer of that category
        return offer.category == gap.category
    same = gap.category is None or offer.category in (gap.category, None)
    return gap.kind in offer.fits and same


def suggest(catalog: Catalog, request: ShopRequest) -> ShopSuggestions:
    """Today's gaps first, then the recurring ones; for each, the cheapest fitting offer not chosen yet."""
    chosen: list[tuple[CatalogOffer, GapKind]] = []
    for gap in _unique([*request.gaps, *request.recurring]):
        fitting = sorted(
            (o for o in catalog.offers if _fits(o, gap) and all(o is not c for c, _ in chosen)),
            key=lambda o: o.price_eur,
        )
        if fitting:
            chosen.append((fitting[0], gap.kind))
        if len(chosen) == MAX_OFFERS:
            break
    lang = request.lang
    return ShopSuggestions(
        offers=[
            Offer(
                partner=catalog.partners[o.partner].say(lang),
                name=o.name.say(lang),
                color=o.color.say(lang) if o.color else None,
                category=o.category,
                price_eur=o.price_eur,
                reason=reason,
                url=o.url,
            )
            for o, reason in chosen
        ],
        demo=catalog.demo,
    )


def _unique(gaps: list[Gap]) -> list[Gap]:
    seen: list[Gap] = []
    for gap in gaps:
        if gap not in seen:
            seen.append(gap)
    return seen
