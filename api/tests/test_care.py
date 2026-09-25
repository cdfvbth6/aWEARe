"""Care and laundry: the rules are pure, the model is faked. No network, no key."""

import pytest
from fastapi.testclient import TestClient

from ai import llm
from ai.laundry import care_plan, correct
from main import create_app, load_fixtures
from models import GarmentCare, Inventory

FIXTURES = load_fixtures()
INVENTORY = FIXTURES.inventory  # g1 stained shirt, g2 wrinkled twin, g3 black jacket, g4 dark jeans, g5 white shoes


def advice(gid: str, group: str = "light", temperature: int = 40, **extra) -> GarmentCare:
    fields = {
        "id": gid, "machine_washable": True, "wash_group": group, "temperature_c": temperature,
        "detergent": "color", "iron": "none", "scrub_stain": None, "stain_care": None,
    }
    return GarmentCare(**(fields | extra))


def test_whites_never_share_a_load_with_darks():
    plan = care_plan(INVENTORY, [advice("g1", "white", 60), advice("g2", "light"), advice("g3", "dark", 30),
                                 advice("g4", "dark", 30), advice("g5", "white", 40)])
    assert [(load.group, load.garment_ids) for load in plan.loads] == [
        ("white", ["g1", "g5"]), ("light", ["g2"]), ("dark", ["g3", "g4"]),
    ]
    assert plan.loads[0].temperature_c == 40  # the gentlest temperature of the load


def test_what_cannot_go_in_the_machine_is_in_no_load():
    plan = care_plan(INVENTORY, [advice("g5", "white", machine_washable=False), advice("g1", "white")])
    assert [load.garment_ids for load in plan.loads] == [["g1"]]
    assert [g.id for g in plan.garments] == ["g1", "g5"]  # inventory order, whatever the model's order


@pytest.mark.parametrize(
    ("group", "asked", "detergent", "washed_at"),
    [("dark", 60, "dark", 30), ("color", 60, "color", 40), ("white", 60, "white", 60), ("light", 60, "delicate", 30)],
)
def test_colours_and_delicates_are_never_washed_too_hot(group, asked, detergent, washed_at):
    assert correct(advice("g2", group, asked, detergent=detergent), INVENTORY).temperature_c == washed_at


def test_a_wrinkled_garment_always_needs_ironing():
    assert correct(advice("g2", iron="none"), INVENTORY).iron == "low"  # g2 was seen wrinkled
    assert correct(advice("g2", iron="high"), INVENTORY).iron == "high"
    assert correct(advice("g3", iron="none"), INVENTORY).iron == "none"


def test_no_stain_advice_for_a_garment_without_a_visible_stain():
    cleaned = correct(advice("g3", scrub_stain=True, stain_care="Τρίψε."), INVENTORY)
    assert cleaned.scrub_stain is None and cleaned.stain_care is None
    kept = correct(advice("g1", scrub_stain=False, stain_care="Κρύο νερό."), INVENTORY)  # g1 has a stain
    assert kept.scrub_stain is False and kept.stain_care == "Κρύο νερό."


def test_mock_care_runs_the_laundry_rules_on_the_fixture():
    client = TestClient(create_app(mock=True, origins=[]))
    body = client.post("/api/care", json={"inventory": INVENTORY.model_dump(mode="json")}).json()
    assert [(load["group"], load["temperature_c"], load["garment_ids"]) for load in body["loads"]] == [
        ("light", 40, ["g1", "g2"]), ("dark", 30, ["g3", "g4"]),
    ]
    assert body["garments"][1]["iron"] == "medium"


@pytest.fixture
def replies(monkeypatch):
    queue: list = []

    def fake(system, prompt, output, model, effort, images, timeout):
        return output.model_validate(queue.pop(0))

    monkeypatch.setitem(llm._PROVIDERS, "anthropic", fake)
    return queue


def test_advice_for_every_garment_or_the_model_is_asked_again(replies):
    everything = FIXTURES.care.model_dump(mode="json")
    replies += [{"garments": everything["garments"][:2]}, everything]
    client = TestClient(create_app(mock=False, origins=[]))
    body = client.post("/api/care", json={"inventory": INVENTORY.model_dump(mode="json")}).json()
    assert len(body["garments"]) == len(INVENTORY.items)
    assert replies == []


def test_care_of_an_empty_inventory_is_empty(replies):
    replies.append({"garments": []})
    client = TestClient(create_app(mock=False, origins=[]))
    body = client.post("/api/care", json={"inventory": Inventory(items=[], frame_issues=[]).model_dump()}).json()
    assert body == {"garments": [], "loads": []}
