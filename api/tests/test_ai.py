"""The AI pipeline with a fake provider: no network, no key."""

import base64

import anthropic
import httpx2
import pytest
from fastapi.testclient import TestClient

from ai import llm
from ai.analyze import decode_image
from ai.llm import AiError
from ai.schemas import STAIN_LIKELY_FROM, STAIN_POSSIBLE_FROM, LlmAnalysis, LlmProposal
from main import create_app, load_fixtures
from models import ErrorCode

JPEG = base64.b64encode(b"\xff\xd8\xff\xe0" + b"\0" * 32).decode()
PNG = base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"\0" * 8).decode()
INVENTORY = load_fixtures()[0].model_dump(mode="json", exclude_none=True)


def raw_garment(zone: str, category: str = "shirt", score: float = 0.0, color: str = "γαλάζιο", **extra) -> dict:
    return {
        "category": category,
        "color": color,
        "color_family": "blue",
        "pattern": "solid",
        "fabric": "cotton",
        "formality": 3,
        "tactile_cue": "κουμπάκια στον γιακά",
        "zone": zone,
        "condition": [],
        "stain_score": score,
        **extra,
    }


@pytest.fixture
def seen() -> list[dict]:
    """What each call to the fake model received, in call order: model, effort and images."""
    return []


@pytest.fixture
def replies(monkeypatch, seen):
    """Queue of what the fake model answers, in call order: a dict, or an exception to raise."""
    queue: list = []

    def fake(system, prompt, output, model, effort, images, timeout):
        seen.append({"model": model, "effort": effort, "images": list(images)})
        reply = queue.pop(0)
        if isinstance(reply, Exception):
            raise reply
        return output.model_validate(reply)

    monkeypatch.setitem(llm._PROVIDERS, "anthropic", fake)
    return queue


@pytest.fixture
def client() -> TestClient:
    return TestClient(create_app(mock=False, origins=[]))


def test_analyze_numbers_garments_and_maps_stain_scores(client, replies):
    replies.append(
        {
            "garments": [
                raw_garment("bottom-right", "shoes", color="λευκά"),
                raw_garment("top-right", score=STAIN_POSSIBLE_FROM, stain_location="γιακάς"),
                raw_garment("top-left", score=STAIN_LIKELY_FROM, stain_location="μανίκι", cleaning_tip="Κρύο νερό."),
                raw_garment("center", "jacket", score=0.1, stain_location="κάτω", id="shirt-7"),
            ],
            "frame_issues": ["cut_off_right"],
        }
    )
    body = client.post("/api/analyze", json={"images_b64": [JPEG], "lang": "el"}).json()
    assert [(g["id"], g["zone"], g["stain"]["level"]) for g in body["items"]] == [
        ("g1", "top-left", "likely"),
        ("g2", "top-right", "possible"),
        ("g3", "center", "none"),
        ("g4", "bottom-right", "none"),
    ]
    assert body["items"][0]["cleaning_tip"] == "Κρύο νερό."
    assert "location" not in body["items"][2]["stain"]  # below the threshold: no stain details
    assert body["frame_issues"] == ["cut_off_right"]


def test_latin_text_in_a_greek_answer_is_retried_once(client, replies):
    replies += [
        {"garments": [raw_garment("center", color="navy blue")], "frame_issues": []},
        {"garments": [raw_garment("center", color="σκούρο μπλε")], "frame_issues": []},
    ]
    body = client.post("/api/analyze", json={"images_b64": [JPEG], "lang": "el"}).json()
    assert body["items"][0]["color"] == "σκούρο μπλε"


def test_two_invalid_answers_are_a_typed_error(client, replies):
    replies += [{"garments": [raw_garment("center", color="navy blue")], "frame_issues": []}] * 2
    response = client.post("/api/analyze", json={"images_b64": [JPEG], "lang": "el"})
    assert response.status_code == 502
    assert response.json() == {"code": "llm_invalid_json", "retryable": True}


def test_english_answers_may_use_latin_letters(client, replies):
    replies.append({"garments": [raw_garment("center", color="navy blue")], "frame_issues": []})
    assert client.post("/api/analyze", json={"images_b64": [JPEG], "lang": "en"}).status_code == 200


def test_every_frame_reaches_the_model_in_order(client, replies, seen):
    replies.append({"garments": [], "frame_issues": []})
    assert client.post("/api/analyze", json={"images_b64": [JPEG, PNG, JPEG]}).status_code == 200
    assert seen[0]["images"] == [("image/jpeg", JPEG), ("image/png", PNG), ("image/jpeg", JPEG)]


@pytest.mark.parametrize("image", ["not base64!", base64.b64encode(b"GIF89a....").decode()])
def test_bad_images_never_reach_the_model(client, replies, seen, image):
    # One bad frame among good ones fails the whole request: the model never sees a partial video.
    response = client.post("/api/analyze", json={"images_b64": [JPEG, image]})
    assert response.status_code == 422
    assert response.json()["code"] == "bad_image"
    assert seen == []


def test_upstream_timeout_is_a_typed_504(client, replies):
    replies.append(AiError(ErrorCode.TIMEOUT))
    response = client.post("/api/analyze", json={"images_b64": [JPEG]})
    assert response.status_code == 504
    assert response.json() == {"code": "timeout", "retryable": True}


def test_unavailable_upstream_is_retried_once(client, replies):
    replies += [AiError(ErrorCode.UPSTREAM_UNAVAILABLE), {"garments": [], "frame_issues": []}]
    assert client.post("/api/analyze", json={"images_b64": [JPEG]}).json() == {"items": [], "frame_issues": []}


def test_recommend_applies_the_stylist_rules_to_the_proposal(client, replies):
    replies.append({"outfit": ["g1", "g4", "g5"], "rationale": "Ταιριάζει για έξοδο."})
    body = client.post("/api/recommend", json={"occasion": "βραδινή έξοδος", "inventory": INVENTORY}).json()
    assert body["outfit"] == ["g2", "g4", "g5"]


def test_recommend_falls_back_to_rules_when_the_model_fails(client, replies):
    replies += [AiError(ErrorCode.LLM_FAILED)]
    response = client.post("/api/recommend", json={"occasion": "δουλειά", "inventory": INVENTORY})
    assert response.status_code == 200
    assert response.json()["outfit"] == ["g2", "g4", "g5", "g3"]


def test_decode_image_accepts_jpeg_and_png():
    assert decode_image(JPEG)[0] == "image/jpeg"
    assert decode_image(PNG)[0] == "image/png"


def test_sdk_errors_map_to_codes(monkeypatch):
    request = httpx2.Request("POST", "https://api.anthropic.com/v1/messages")

    class FakeMessages:
        def __init__(self, error):
            self.error = error

        def parse(self, **_):
            raise self.error

    def call_with(error):
        fake = type("Client", (), {"beta": type("Beta", (), {"messages": FakeMessages(error)})()})()
        monkeypatch.setattr(llm, "_anthropic_client", fake)
        with pytest.raises(AiError) as caught:
            llm._call_anthropic("s", "p", LlmProposal, "m", "low", (), 5.0)
        return caught.value.code

    assert call_with(anthropic.APITimeoutError(request=request)) == ErrorCode.TIMEOUT
    assert call_with(anthropic.APIConnectionError(request=request)) == ErrorCode.UPSTREAM_UNAVAILABLE


def test_llm_schemas_have_no_ids():
    assert "id" not in LlmAnalysis.model_json_schema()["$defs"]["LlmGarment"]["properties"]


def test_eval_scores_stains_per_category(monkeypatch, tmp_path):
    from ai import eval as ev
    from models import Garment

    def found(gid, category, level):
        return Garment(id=gid, category=category, color="μαύρο", color_family="black", pattern="solid",
                       fabric="cotton", formality=3,
                       tactile_cue="κουμπιά", zone="center", condition=[], stain={"level": level})

    items = [found("g1", "shirt", "likely"), found("g2", "jeans", "none")]
    monkeypatch.setattr(ev, "analyze_frames", lambda _: type("Result", (), {"items": items}))
    monkeypatch.setattr(ev, "FIXTURES", tmp_path)
    (tmp_path / "a.jpg").write_bytes(b"\xff\xd8\xff")
    labels = {"a.jpg": [{"category": "shirt", "stained": True}, {"category": "shirt", "stained": False},
                        {"category": "jeans", "stained": True}]}
    assert ev.score(labels) == {"count_accuracy": 0.0, "category_accuracy": 2 / 3,
                                "stain_precision": 1.0, "stain_recall": 0.5}


def test_live_asks_the_fast_model_without_reasoning(client, replies, seen):
    replies.append({"garment_count": 3, "frame_issues": ["cut_off_left", "cosmic_rays"]})
    body = client.post("/api/live", json={"image_b64": JPEG}).json()
    assert body == {"garment_count": 3, "frame_issues": ["cut_off_left"]}
    assert seen == [{"model": llm.LIVE_MODEL, "effort": None, "images": [("image/jpeg", JPEG)]}]


def test_live_is_not_retried_past_its_deadline(client, replies, seen):
    replies += [AiError(ErrorCode.UPSTREAM_UNAVAILABLE), {"garment_count": 1, "frame_issues": []}]
    response = client.post("/api/live", json={"image_b64": JPEG})
    assert response.status_code == 503
    assert len(seen) == 1  # a late view is useless: the web client asks again with a new frame


def test_live_bad_image_never_reaches_the_model(client, replies, seen):
    response = client.post("/api/live", json={"image_b64": "not base64!"})
    assert response.json() == {"code": "bad_image", "retryable": False}
    assert seen == []


@pytest.mark.parametrize("effort", [None, "low"])
def test_only_reasoning_calls_send_thinking_effort_and_fallback(monkeypatch, effort):
    sent: dict = {}

    class FakeMessages:
        def parse(self, **kwargs):
            sent.update(kwargs)
            return type("Response", (), {"stop_reason": "end_turn", "parsed_output": LlmProposal(outfit=[], rationale="")})()

    fake = type("Client", (), {"beta": type("Beta", (), {"messages": FakeMessages()})()})()
    monkeypatch.setattr(llm, "_anthropic_client", fake)
    llm._call_anthropic("s", "p", LlmProposal, "some-model", effort, (), 5.0)
    assert sent["model"] == "some-model"
    reasoning = {"thinking", "output_config", "betas", "fallbacks"}
    if effort is None:
        assert not reasoning & sent.keys()  # Haiku 4.5 would reject them
    else:
        assert reasoning <= sent.keys()


def test_analyze_passes_the_condition_through(client, replies):
    replies.append({"garments": [raw_garment("center", condition=["wrinkled", "inside_out"])], "frame_issues": []})
    body = client.post("/api/analyze", json={"images_b64": [JPEG]}).json()
    assert body["items"][0]["condition"] == ["wrinkled", "inside_out"]


STAINED = INVENTORY["items"][0]  # g1: coffee on the right sleeve


def test_stain_asks_the_main_model_for_a_grid_cell(client, replies, seen):
    replies.append({"cell": 13, "kind": "καφές", "cleaning_tip": "Κρύο νερό από την ανάποδη."})
    body = client.post("/api/stain", json={"image_b64": JPEG, "garment": STAINED}).json()
    assert body == {"cell": 13, "kind": "καφές", "cleaning_tip": "Κρύο νερό από την ανάποδη."}
    assert seen[0]["model"] == llm.MODEL and seen[0]["effort"] == "low"
    assert seen[0]["images"] == [("image/jpeg", JPEG)]


def test_no_visible_stain_is_no_cell_not_a_guess(client, replies):
    replies.append({"cell": None, "kind": None, "cleaning_tip": None})
    body = client.post("/api/stain", json={"image_b64": JPEG, "garment": STAINED}).json()
    assert body == {"cell": None, "kind": None, "cleaning_tip": None}


def test_stain_tip_in_latin_letters_is_retried_for_greek(client, replies):
    replies += [
        {"cell": 3, "kind": "coffee", "cleaning_tip": "Cold water."},
        {"cell": 3, "kind": "καφές", "cleaning_tip": "Κρύο νερό."},
    ]
    body = client.post("/api/stain", json={"image_b64": JPEG, "garment": STAINED, "lang": "el"}).json()
    assert body["kind"] == "καφές"


def test_stain_bad_image_never_reaches_the_model(client, replies, seen):
    response = client.post("/api/stain", json={"image_b64": "not base64!", "garment": STAINED})
    assert response.json()["code"] == "bad_image"
    assert seen == []


def test_the_model_sees_the_front_then_the_back_and_says_the_side(client, replies, seen):
    replies.append({"garments": [raw_garment("center", score=STAIN_LIKELY_FROM, stain_side="back")], "frame_issues": []})
    body = client.post("/api/analyze", json={"images_b64": [JPEG], "back_images_b64": [PNG]}).json()
    assert seen[0]["images"] == [("image/jpeg", JPEG), ("image/png", PNG)]
    assert body["items"][0]["stain"]["side"] == "back"


def test_without_the_back_no_stain_can_be_on_the_back(client, replies):
    replies.append({"garments": [raw_garment("center", score=STAIN_LIKELY_FROM, stain_side="back")], "frame_issues": []})
    body = client.post("/api/analyze", json={"images_b64": [JPEG]}).json()
    assert body["items"][0]["stain"]["side"] == "front"


def test_a_garment_without_a_stain_has_no_side(client, replies):
    replies.append({"garments": [raw_garment("center", score=0.0, stain_side="back")], "frame_issues": []})
    body = client.post("/api/analyze", json={"images_b64": [JPEG], "back_images_b64": [JPEG]}).json()
    assert "side" not in body["items"][0]["stain"]
