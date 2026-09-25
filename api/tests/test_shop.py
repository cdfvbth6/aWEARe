from fastapi.testclient import TestClient

from main import create_app
from models import Gap, ShopRequest
from shop.partners import MAX_OFFERS, load_catalog, suggest

CATALOG = load_catalog()


def ask(*gaps: dict, recurring: tuple[dict, ...] = (), lang: str = "el"):
    request = ShopRequest(gaps=[Gap(**g) for g in gaps], recurring=[Gap(**g) for g in recurring], lang=lang)
    return suggest(CATALOG, request)


def test_one_offer_per_gap_the_cheapest_that_fits():
    result = ask({"kind": "rain"}, {"kind": "more_formal"})
    assert [(o.reason, o.name) for o in result.offers] == [("rain", "ομπρέλα τσέπης"), ("more_formal", "επίσημο πουκάμισο")]
    assert result.demo is True


def test_a_stain_gap_offers_the_same_category_or_a_service():
    offer = ask({"kind": "unstained", "category": "shirt"}).offers[0]
    assert offer.category is None and offer.partner == "Καθαριστήριο Φροντίδα"  # cheaper than a new shirt


def test_a_warm_layer_gap_offers_the_cheapest_layer_of_any_kind():
    assert ask({"kind": "warm_layer"}).offers[0].name == "ελαφρύ μπουφάν"  # before the cardigan and the raincoat


def test_recurring_gaps_from_the_profile_come_after_todays_and_the_list_stays_short():
    result = ask(
        {"kind": "rain"},
        recurring=({"kind": "rain"}, {"kind": "missing", "category": "shoes"}, {"kind": "more_casual"}, {"kind": "more_formal"}),
    )
    assert [o.reason for o in result.offers] == ["rain", "missing", "more_casual"]
    assert len(result.offers) == MAX_OFFERS


def test_no_gaps_no_offers_and_english_names():
    assert ask().offers == []
    assert ask({"kind": "rain"}, lang="en").offers[0].name == "pocket umbrella"


def test_every_gap_kind_but_missing_has_an_offer():
    kinds = {kind for offer in CATALOG.offers for kind in offer.fits}
    assert kinds == {"more_formal", "more_casual", "warm_layer", "rain", "unstained"}


def test_shop_route_works_with_and_without_mock():
    for mock in (True, False):
        client = TestClient(create_app(mock=mock, origins=[]))
        body = client.post("/api/shop", json={"gaps": [{"kind": "rain"}], "lang": "el"}).json()
        assert body["offers"][0]["partner"] == "Ψιχάλα"


def test_shop_refuses_an_unknown_gap():
    client = TestClient(create_app(mock=True, origins=[]))
    response = client.post("/api/shop", json={"gaps": [{"kind": "sponsored"}]})
    assert response.json() == {"code": "bad_request", "retryable": False}
