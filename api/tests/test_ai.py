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
INVENTORY = load_fixtures().inventory.model_dump(mode="json", exclude_none=True)


def raw_garment(zone: str, category: str = "shirt", score: float = 0.0, color: str = "γαλάζιο", **extra) -> dict:
    return {
        "category": category,
        "color": color,
        "pattern": "solid",
        "formality": 3,
        "tactile_cue": "κουμπάκια στον γιακά",
        "zone": zone,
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
        return Garment(id=gid, category=category, color="μαύρο", pattern="solid", formality=3,
                       tactile_cue="κουμπιά", zone="center", stain={"level": level})

    items = [found("g1", "shirt", "likely"), found("g2", "jeans", "none")]
    monkeypatch.setattr(ev, "analyze_frames", lambda _: type("Result", (), {"items": items}))
    monkeypatch.setattr(ev, "FIXTURES", tmp_path)
    (tmp_path / "a.jpg").write_bytes(b"\xff\xd8\xff")
    labels = {"a.jpg": [{"category": "shirt", "stained": True}, {"category": "shirt", "stained": False},
                        {"category": "jeans", "stained": True}]}
    assert ev.score(labels) == {"count_accuracy": 0.0, "category_accuracy": 2 / 3,
                                "stain_precision": 1.0, "stain_recall": 0.5}


def test_recommend_passes_the_whole_utterance_with_the_mood(client, monkeypatch):
    sent = {}

    def fake(system, prompt, output, model, effort, images, timeout):
        sent["system"], sent["prompt"] = system, prompt
        return output.model_validate({"outfit": ["g2", "g4", "g5"], "rationale": "Άνετο για τη δουλειά."})

    monkeypatch.setitem(llm._PROVIDERS, "anthropic", fake)
    client.post("/api/recommend", json={"occasion": "δουλειά, κάτι άνετο", "inventory": INVENTORY})
    assert "Occasion: δουλειά, κάτι άνετο" in sent["prompt"]
    assert "how they want to feel" in sent["system"]
    assert "formality 3 to 4" in sent["system"]  # the mood never widens the occasion's range


def test_care_label_reads_with_the_model_and_validates_frames_first(client, replies):
    replies.append({"readable": True, "wash_temp_c": 40, "symbols": ["hand_wash", "do_not_iron", "nonsense"]})
    body = client.post("/api/care-label", json={"images_b64": [JPEG], "lang": "el"}).json()
    assert body == {"readable": True, "wash_temp_c": 40, "symbols": ["hand_wash", "do_not_iron"]}

    response = client.post("/api/care-label", json={"images_b64": ["not an image"]})
    assert response.json()["code"] == "bad_image"
    assert replies == []  # the bad frame never reached the model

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


def test_recommend_with_a_place_gives_the_model_the_weather(client, monkeypatch):
    from ai import recommend as recommend_module
    from models import Weather

    sent = {}

    def fake(system, prompt, output, model, effort, images, timeout):
        sent["prompt"] = prompt
        return output.model_validate({"outfit": ["g2", "g4", "g5"], "rationale": "Ταιριάζει."})

    monkeypatch.setitem(llm._PROVIDERS, "anthropic", fake)
    forecast = Weather(place="Θεσσαλονίκη", now_c=19, min_c=12, max_c=21, evening_c=13, rain_prob=10)
    monkeypatch.setattr(recommend_module, "forecast", lambda place, lang: forecast)
    body = client.post(
        "/api/recommend", json={"occasion": "δουλειά", "inventory": INVENTORY, "place": "Θεσσαλονίκη"}
    ).json()
    assert "Weather today in Θεσσαλονίκη" in sent["prompt"] and "evening 13 °C" in sent["prompt"]
    assert body["weather"]["evening_c"] == 13
    assert "g3" in body["outfit"]  # 12 °C: the jacket goes in by rule, whatever the model chose
