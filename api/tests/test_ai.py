"""The AI pipeline with a fake provider: no network, no key."""

import base64

import httpx
import pytest
from fastapi.testclient import TestClient

from ai import llm
from ai.analyze import decode_image
from ai.llm import AiError
from ai.schemas import STAIN_LIKELY_FROM, STAIN_POSSIBLE_FROM, LlmAnalysis, LlmProposal
from main import create_app
from models import ErrorCode
from tests.samples import load_fixtures

JPEG = base64.b64encode(b"\xff\xd8\xff\xe0" + b"\0" * 32).decode()
PNG = base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"\0" * 8).decode()
INVENTORY = load_fixtures().inventory.model_dump(mode="json", exclude_none=True)
# The second look (ai/stain_check.py) sees the stain again: it stays as the analysis said.
SEEN_AGAIN = {"seen": "a brown patch", "verdict": "stain"}


def raw_garment(zone: str, category: str = "shirt", score: float = 0.0, color: str = "γαλάζιο", **extra) -> dict:
    return {
        "cues": ["shirt collar", "button placket"],
        "category": category,
        "color": color,
        "color_family": "blue",
        "pattern": "solid",
        "fabric": "cotton",
        "formality": 3,
        "wear": ["casual", "work"],
        "tactile_cue": "κουμπάκια στον γιακά",
        "zone": zone,
        "condition": [],
        "from_left": 1,
        "stain_score": score,
        "cleaning_tip": "",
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

    monkeypatch.setattr(llm, "_call", fake)
    monkeypatch.setattr(llm, "_sleep", lambda seconds: None)
    return queue


@pytest.fixture
def client() -> TestClient:
    return TestClient(create_app(origins=[]))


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
    replies += [SEEN_AGAIN] * 2  # one second look per stain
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


def test_a_hole_reaches_the_list_in_greek(client, replies):
    replies += [
        {"garments": [raw_garment("center", "socks", damage="hole at the heel")], "frame_issues": []},
        {"garments": [raw_garment("center", "socks", damage="τρύπα στη φτέρνα")], "frame_issues": []},
        {"seen": "a hole at the heel", "verdict": "damage"},  # the second look sees the hole too
    ]
    body = client.post("/api/analyze", json={"images_b64": [JPEG], "lang": "el"}).json()
    assert body["items"][0]["damage"] == "τρύπα στη φτέρνα"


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


def test_a_busy_or_missing_model_hands_over_to_the_next_newest(client, replies, seen):
    busy, gone = AiError(ErrorCode.UPSTREAM_UNAVAILABLE), AiError(ErrorCode.LLM_FAILED, "404 NOT_FOUND")
    replies += [busy, gone, {"garments": [], "frame_issues": []}]
    assert client.post("/api/analyze", json={"images_b64": [JPEG]}).json() == {"items": [], "frame_issues": []}
    assert [call["model"] for call in seen] == [llm.MODEL, *llm.FALLBACK_MODELS[:2]]


def test_a_refused_request_is_not_handed_over(client, replies, seen):
    replies.append(AiError(ErrorCode.LLM_FAILED, "400 INVALID_ARGUMENT"))
    assert client.post("/api/analyze", json={"images_b64": [JPEG]}).json()["code"] == "llm_failed"
    assert len(seen) == 1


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


def test_llm_schemas_have_no_ids():
    assert "id" not in LlmAnalysis.model_json_schema()["$defs"]["LlmGarment"]["properties"]


def test_eval_scores_stains_per_category(monkeypatch, tmp_path):
    from ai import eval as ev
    from models import Garment

    def found(gid, category, level):
        return Garment(
            id=gid,
            category=category,
            color="μαύρο",
            color_family="black",
            pattern="solid",
            fabric="cotton",
            formality=3,
            tactile_cue="κουμπιά",
            zone="center",
            condition=[],
            stain={"level": level},
        )

    items = [found("g1", "shirt", "likely"), found("g2", "jeans", "none")]
    monkeypatch.setattr(ev, "analyze_frames", lambda _: type("Result", (), {"items": items}))
    monkeypatch.setattr(ev, "FIXTURES", tmp_path)
    (tmp_path / "a.jpg").write_bytes(b"\xff\xd8\xff")
    labels = {
        "a.jpg": [
            {"category": "shirt", "stained": True},
            {"category": "shirt", "stained": False},
            {"category": "jeans", "stained": True},
        ]
    }
    assert ev.score(labels) == {
        "count_accuracy": 0.0,
        "category_accuracy": 2 / 3,
        "stain_precision": 1.0,
        "stain_recall": 0.5,
    }


def test_recommend_passes_the_whole_utterance_with_the_mood(client, monkeypatch):
    sent = {}

    def fake(system, prompt, output, model, effort, images, timeout):
        sent["system"], sent["prompt"] = system, prompt
        return output.model_validate({"outfit": ["g2", "g4", "g5"], "rationale": "Άνετο για τη δουλειά."})

    monkeypatch.setattr(llm, "_call", fake)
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
    replies.append(
        {
            "garments": [{"category": "shirt", "color": "γαλάζιο", "zone": "center"}],
            "frame_issues": ["cut_off_left", "cosmic_rays"],
        }
    )
    body = client.post("/api/live", json={"image_b64": JPEG}).json()
    assert body == {
        "garments": [{"category": "shirt", "name": None, "color": "γαλάζιο", "zone": "center", "seen_as": None}],
        "frame_issues": ["cut_off_left"],
        "garment_count": 1,
    }
    assert seen == [{"model": llm.LIVE_MODEL, "effort": None, "images": [("image/jpeg", JPEG)]}]


def test_live_keeps_only_numbers_the_web_sent_and_each_once(client, replies):
    named = [{"number": 1, "category": "jeans", "color": "σκούρο μπλε"}]
    garments = [
        {"category": "shirt", "color": "γαλάζιο", "zone": "top-left", "seen_as": 7},  # never named: a new garment
        {"category": "jeans", "color": "σκούρο μπλε", "zone": "center", "seen_as": 1},
        {
            "category": "jeans",
            "color": "μπλε",
            "zone": "bottom-left",
            "seen_as": 1,
        },  # the same number twice: the second one is new
    ]
    replies.append({"garments": garments, "frame_issues": []})
    body = client.post("/api/live", json={"image_b64": JPEG, "seen": named}).json()
    assert [g["seen_as"] for g in body["garments"]] == [None, 1, None]


def test_live_is_not_retried_past_its_deadline(client, replies, seen):
    replies += [AiError(ErrorCode.UPSTREAM_UNAVAILABLE), {"garments": [], "frame_issues": []}]
    response = client.post("/api/live", json={"image_b64": JPEG})
    assert response.status_code == 503
    assert len(seen) == 1  # a late view is useless: the web client asks again with a new frame


def test_the_live_schema_goes_to_gemini_without_the_list_limit_it_refuses():
    from pydantic import ValidationError

    from models import MAX_SEEN, LiveView

    assert "maxItems" in str(LiveView.model_json_schema())  # the contract keeps its limit
    sent = llm.gemini_schema(LiveView)
    assert "maxItems" not in str(sent)
    assert sent["$defs"]["LiveGarment"] == LiveView.model_json_schema()["$defs"]["LiveGarment"]
    garment = {"category": "shirt", "color": "λευκό", "zone": "center"}
    with pytest.raises(ValidationError):  # and the answer is still checked against it
        LiveView.model_validate({"garments": [garment] * (MAX_SEEN + 1), "frame_issues": []})


def test_live_bad_image_never_reaches_the_model(client, replies, seen):
    response = client.post("/api/live", json={"image_b64": "not base64!"})
    assert response.json() == {"code": "bad_image", "retryable": False}
    assert seen == []


def test_recommend_with_a_place_gives_the_model_the_weather(client, monkeypatch):
    from ai import recommend as recommend_module
    from models import Weather

    sent = {}

    def fake(system, prompt, output, model, effort, images, timeout):
        sent["prompt"] = prompt
        return output.model_validate({"outfit": ["g2", "g4", "g5"], "rationale": "Ταιριάζει."})

    monkeypatch.setattr(llm, "_call", fake)
    forecast = Weather(place="Θεσσαλονίκη", now_c=19, min_c=12, max_c=21, evening_c=13, rain_prob=10)
    monkeypatch.setattr(recommend_module, "forecast", lambda place, lang: forecast)
    body = client.post(
        "/api/recommend", json={"occasion": "δουλειά", "inventory": INVENTORY, "place": "Θεσσαλονίκη"}
    ).json()
    assert "Weather today in Θεσσαλονίκη" in sent["prompt"] and "evening 13 °C" in sent["prompt"]
    assert body["weather"]["evening_c"] == 13
    assert "g3" in body["outfit"]  # 12 °C: the cardigan goes in by rule, whatever the model chose


class FakeModels:
    """Stands in for genai's client.models: records the call, answers or raises."""

    def __init__(self, answer: str = '{"outfit": [], "rationale": ""}', finish: str = "STOP", error=None):
        self.answer, self.finish, self.error, self.sent = answer, finish, error, {}

    def generate_content(self, **kwargs):
        from google.genai import types

        self.sent.update(kwargs)
        if self.error:
            raise self.error
        candidate = type("Candidate", (), {"finish_reason": types.FinishReason(self.finish)})()
        return type("Response", (), {"candidates": [candidate], "text": self.answer})()


def gemini_call(monkeypatch, models: FakeModels, effort="low", images=()):
    monkeypatch.setattr(llm, "_gemini_client", type("Client", (), {"models": models})())
    return llm._call_gemini("system", "prompt", LlmProposal, "some-model", effort, images, 5.0)


def test_gemini_gets_frames_first_the_json_schema_and_the_thinking_level(monkeypatch):
    from google.genai import types

    models = FakeModels()
    gemini_call(monkeypatch, models, effort="low", images=[("image/jpeg", JPEG)])
    config = models.sent["config"]
    assert models.sent["model"] == "some-model"
    assert [part.inline_data is not None for part in models.sent["contents"]] == [True, False]
    assert config.system_instruction == "system"
    assert config.response_json_schema == LlmProposal.model_json_schema()
    assert config.thinking_config.thinking_level == types.ThinkingLevel.LOW
    assert models.sent["contents"][0].media_resolution == llm.DETAIL  # small stains need the detail


def test_gemini_is_told_a_deadline_it_accepts_while_we_wait_less(monkeypatch):
    models = FakeModels()
    gemini_call(monkeypatch, models)  # 5 s left
    http = models.sent["config"].http_options
    assert http.timeout == 5000
    assert http.headers == {"X-Server-Timeout": "10"}


def test_gemini_live_calls_leave_thinking_to_the_model(monkeypatch):
    models = FakeModels()
    gemini_call(monkeypatch, models, effort=None, images=[("image/jpeg", JPEG)])
    assert models.sent["config"].thinking_config is None
    assert models.sent["contents"][0].media_resolution is None  # the small live frame stays fast


def test_every_output_schema_is_accepted_by_the_sdk():
    """response_schema refused the int enum of formality; the JSON schema path must take all four."""
    from google.genai import types

    from models import CareLabel, LiveView

    for output in (LlmAnalysis, LlmProposal, CareLabel, LiveView):
        types.GenerateContentConfig(
            response_mime_type="application/json", response_json_schema=output.model_json_schema()
        )


@pytest.mark.parametrize(
    ("error", "code"),
    [
        (httpx.ReadTimeout("slow"), ErrorCode.TIMEOUT),
        (httpx.ConnectError("offline"), ErrorCode.UPSTREAM_UNAVAILABLE),
        ("429", ErrorCode.UPSTREAM_UNAVAILABLE),  # the free tier's quota
        ("503", ErrorCode.UPSTREAM_UNAVAILABLE),
        ("400", ErrorCode.LLM_FAILED),
    ],
)
def test_gemini_errors_map_to_codes(monkeypatch, error, code):
    from google.genai import errors

    if isinstance(error, str):
        error = errors.APIError(int(error), {"error": {"message": "x"}})
    with pytest.raises(AiError) as caught:
        gemini_call(monkeypatch, FakeModels(error=error))
    assert caught.value.code == code


def test_gemini_refusal_logs_only_its_status(monkeypatch, caplog):
    from google.genai import errors

    secret = "user text that must never reach the logs"
    error = errors.APIError(404, {"error": {"message": secret, "status": "NOT_FOUND"}})
    monkeypatch.setattr(llm, "_gemini_client", type("Client", (), {"models": FakeModels(error=error)})())
    with caplog.at_level("INFO"), pytest.raises(AiError):
        llm.complete(system="s", prompt="p", output=LlmProposal, effort="low", model="some-model")
    assert "model some-model llm_failed 404 NOT_FOUND" in caplog.text
    assert secret not in caplog.text


def test_gemini_safety_block_is_llm_failed_and_bad_json_is_retried(monkeypatch):
    with pytest.raises(AiError) as caught:
        gemini_call(monkeypatch, FakeModels(finish="SAFETY"))
    assert caught.value.code == ErrorCode.LLM_FAILED
    for models in (FakeModels(finish="MAX_TOKENS"), FakeModels(answer="{not json")):
        with pytest.raises(llm.InvalidOutput):
            gemini_call(monkeypatch, models)


def test_analyze_passes_the_condition_through(client, replies):
    replies.append({"garments": [raw_garment("center", condition=["wrinkled", "inside_out"])], "frame_issues": []})
    body = client.post("/api/analyze", json={"images_b64": [JPEG]}).json()
    assert body["items"][0]["condition"] == ["wrinkled", "inside_out"]


def test_analyze_passes_wear_through_and_drops_an_unknown_kind(client, replies):
    replies.append({"garments": [raw_garment("center", wear=["home", "picnic", "sport"])], "frame_issues": []})
    body = client.post("/api/analyze", json={"images_b64": [JPEG]}).json()
    assert body["items"][0]["wear"] == ["home", "sport"]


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


def test_the_first_attempt_leaves_time_for_the_fallback_after_a_short_wait(monkeypatch):
    timeouts, waits = [], []

    def busy(system, prompt, output, model, effort, images, timeout):
        timeouts.append(round(timeout))
        raise AiError(ErrorCode.UPSTREAM_UNAVAILABLE)

    monkeypatch.setattr(llm, "_call", busy)
    monkeypatch.setattr(llm, "_sleep", waits.append)
    with pytest.raises(AiError):
        llm.complete(system="s", prompt="p", output=LlmProposal, effort="low")
    assert timeouts[0] == round(min(llm.DEADLINE_S - llm.FALLBACK_RESERVE_S, llm.FIRST_TRY_MAX_S))  # a hang is cut short
    assert timeouts[1] >= llm.MIN_RETRY_S
    assert waits == [llm.BACKOFF_S] * len(llm.FALLBACK_MODELS)  # every fallback tried, a short wait before each


def test_the_defaults_are_the_newest_flash_the_previous_one_and_the_fast_lite(monkeypatch):
    assert (llm.MODEL, llm.LIVE_MODEL) == ("gemini-3.8-flash", "gemini-3.5-flash-lite")
    assert llm.FALLBACK_MODELS == ["gemini-3.7-flash", "gemini-3.6-flash", "gemini-3.5-flash"]
    assert llm.TTS_MODEL == "gemini-3.8-flash-tts" and llm.TTS_FALLBACK_MODELS[0] == "gemini-3.8-flash-lite-tts"


def test_a_missing_gemini_key_is_a_clear_failure(monkeypatch):
    monkeypatch.setattr(llm, "_gemini_client", None)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    with pytest.raises(AiError) as caught:
        llm._call_gemini("system", "prompt", LlmProposal, "some-model", None, (), 5.0)
    assert (caught.value.code, caught.value.upstream) == (ErrorCode.LLM_FAILED, "no GEMINI_API_KEY")


def _api_error(code: int, message: str = "x"):
    from google.genai import errors

    return errors.APIError(code, {"error": {"message": message}})


@pytest.mark.parametrize(
    ("error", "status"),
    [
        (None, "ok"),
        (_api_error(400, "API key not valid. Please pass a valid API key."), "invalid_key"),
        (_api_error(403, "This API method requires billing to be enabled."), "no_credits"),
        (_api_error(403, "Permission denied."), "no_access"),
        (_api_error(404, "models/gemini-x is not found"), "model_not_found"),
        (_api_error(503, "The model is overloaded."), "busy"),
        (_api_error(400, "something else"), "bad_request"),
        (httpx.ConnectError("offline"), "unreachable"),
    ],
)
def test_the_ai_check_names_what_is_wrong(monkeypatch, error, status):
    monkeypatch.setattr(llm, "_checked", None)
    monkeypatch.setenv("GEMINI_API_KEY", "AIzaSy-a-well-shaped-test-value")
    monkeypatch.setattr(llm, "_gemini_client", type("Client", (), {"models": FakeModels(error=error)})())
    assert llm.check_ai() == status


def test_the_ai_check_without_a_key_and_its_one_minute_cache(monkeypatch):
    monkeypatch.setattr(llm, "_checked", None)
    monkeypatch.setattr(llm, "_gemini_client", None)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    assert llm.check_ai() == "no_key"
    monkeypatch.setenv("GEMINI_API_KEY", "set-now")
    assert llm.check_ai() == "no_key"  # cached: the public endpoint costs at most a call a minute


@pytest.mark.parametrize(
    ("value", "status"),
    [
        ('"AIzaSyabcdefghijklmnopqrstuvwxyz"', "malformed_key"),
        ("GEMINI_API_KEY=AIzaSyabcdefghijklmnopqrstuvwxyz", "malformed_key"),
        ("AIzaSyabcdefghij\u200bklmnopqrstuvwxyz", "malformed_key"),  # a hidden zero-width space
        ("  AIzaSyabcdefghijklmnopqrstuvwxyz \n", "ok"),  # spaces around are cut
        ("AQ.Ab8abcdefghijklmnopqrstuvwxyz_-0123", "ok"),  # the newer key format, with a dot
    ],
)
def test_a_key_pasted_wrong_is_told_apart_from_a_rejected_one(monkeypatch, value, status):
    monkeypatch.setattr(llm, "_checked", None)
    monkeypatch.setattr(llm, "_gemini_client", type("Client", (), {"models": FakeModels()})())
    monkeypatch.setenv("GEMINI_API_KEY", value)
    assert llm.check_ai() == status


def test_the_key_hint_shows_only_what_ai_studio_shows(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "AIzaSy" + "x" * 29 + "RQAA")
    assert llm.key_hint() == "...RQAA, 39 characters"
    monkeypatch.delenv("GEMINI_API_KEY")
    assert llm.key_hint() is None


def test_the_model_sees_the_front_then_the_back_and_says_the_side(client, replies, seen):
    replies.append(
        {"garments": [raw_garment("center", score=STAIN_LIKELY_FROM, stain_side="back")], "frame_issues": []}
    )
    replies.append(SEEN_AGAIN)
    body = client.post("/api/analyze", json={"images_b64": [JPEG], "back_images_b64": [PNG]}).json()
    assert seen[0]["images"] == [("image/jpeg", JPEG), ("image/png", PNG)]
    assert body["items"][0]["stain"]["side"] == "back"


def test_without_the_back_no_stain_can_be_on_the_back(client, replies):
    replies.append(
        {"garments": [raw_garment("center", score=STAIN_LIKELY_FROM, stain_side="back")], "frame_issues": []}
    )
    replies.append(SEEN_AGAIN)
    body = client.post("/api/analyze", json={"images_b64": [JPEG]}).json()
    assert body["items"][0]["stain"]["side"] == "front"


def test_garments_named_while_filming_keep_their_numbers(client, replies, seen):
    named = [
        {"number": 1, "category": "jeans", "color": "σκούρο μπλε"},
        {"number": 2, "category": "shoes", "color": "λευκά"},
    ]
    replies.append(
        {
            "garments": [
                raw_garment("top-left", "tshirt"),  # new: after the named ones, whatever its zone
                raw_garment("bottom-right", "shoes", seen_as=2),
                raw_garment("center", "jeans", seen_as=1),
            ],
            "frame_issues": [],
        }
    )
    body = client.post("/api/analyze", json={"images_b64": [JPEG], "scan_images_b64": [PNG], "seen": named}).json()
    assert [(g["id"], g["category"]) for g in body["items"]] == [("g1", "jeans"), ("g2", "shoes"), ("g3", "tshirt")]
    assert "seen_as" not in body["items"][0]
    assert seen[0]["images"] == [("image/jpeg", JPEG), ("image/png", PNG)]  # the scan frames come last


def test_a_garment_without_a_stain_has_no_side(client, replies):
    replies.append({"garments": [raw_garment("center", score=0.0, stain_side="back")], "frame_issues": []})
    body = client.post("/api/analyze", json={"images_b64": [JPEG], "back_images_b64": [JPEG]}).json()
    assert "side" not in body["items"][0]["stain"]


def test_a_stain_always_comes_with_a_tip(client, replies):
    from ai.schemas import FALLBACK_TIP

    replies.append(
        {
            "garments": [
                raw_garment("top-left", score=STAIN_LIKELY_FROM),  # the model gave no tip
                raw_garment("top-right", score=STAIN_LIKELY_FROM, cleaning_tip="Κρύο νερό από την ανάποδη."),
                raw_garment("center", score=0.0, cleaning_tip="Τίποτα."),  # no stain, no tip
            ],
            "frame_issues": [],
        }
    )
    replies += [SEEN_AGAIN] * 2
    items = client.post("/api/analyze", json={"images_b64": [JPEG], "lang": "el"}).json()["items"]
    assert [g.get("cleaning_tip") for g in items] == [FALLBACK_TIP["el"], "Κρύο νερό από την ανάποδη.", None]
