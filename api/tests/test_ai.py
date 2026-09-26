"""The AI pipeline with a fake provider: no network, no key."""

import base64

import httpx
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
        "color_family": "blue",
        "pattern": "solid",
        "fabric": "cotton",
        "formality": 3,
        "wear": ["casual", "work"],
        "tactile_cue": "κουμπάκια στον γιακά",
        "zone": zone,
        "condition": [],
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


def test_unavailable_upstream_is_retried_once_on_the_fallback_model(client, replies, seen):
    replies += [AiError(ErrorCode.UPSTREAM_UNAVAILABLE), {"garments": [], "frame_issues": []}]
    assert client.post("/api/analyze", json={"images_b64": [JPEG]}).json() == {"items": [], "frame_issues": []}
    assert [call["model"] for call in seen] == [llm.MODEL, llm.FALLBACK_MODEL]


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
    replies.append({"garments": [{"category": "shirt", "color": "γαλάζιο", "zone": "center"}], "frame_issues": ["cut_off_left", "cosmic_rays"]})
    body = client.post("/api/live", json={"image_b64": JPEG}).json()
    assert body == {
        "garments": [{"category": "shirt", "color": "γαλάζιο", "zone": "center", "seen_as": None}],
        "frame_issues": ["cut_off_left"],
        "garment_count": 1,
    }
    assert seen == [{"model": llm.LIVE_MODEL, "effort": None, "images": [("image/jpeg", JPEG)]}]


def test_live_keeps_only_numbers_the_web_sent_and_each_once(client, replies):
    named = [{"number": 1, "category": "jeans", "color": "σκούρο μπλε"}]
    garments = [
        {"category": "shirt", "color": "γαλάζιο", "zone": "top-left", "seen_as": 7},  # never named: a new garment
        {"category": "jeans", "color": "σκούρο μπλε", "zone": "center", "seen_as": 1},
        {"category": "jeans", "color": "μπλε", "zone": "bottom-left", "seen_as": 1},  # the same number twice: the second one is new
    ]
    replies.append({"garments": garments, "frame_issues": []})
    body = client.post("/api/live", json={"image_b64": JPEG, "seen": named}).json()
    assert [g["seen_as"] for g in body["garments"]] == [None, 1, None]


def test_live_is_not_retried_past_its_deadline(client, replies, seen):
    replies += [AiError(ErrorCode.UPSTREAM_UNAVAILABLE), {"garments": [], "frame_issues": []}]
    response = client.post("/api/live", json={"image_b64": JPEG})
    assert response.status_code == 503
    assert len(seen) == 1  # a late view is useless: the web client asks again with a new frame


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


def test_gemini_is_told_a_deadline_it_accepts_while_we_wait_less(monkeypatch):
    models = FakeModels()
    gemini_call(monkeypatch, models)  # 5 s left
    http = models.sent["config"].http_options
    assert http.timeout == 5000
    assert http.headers == {"X-Server-Timeout": "10"}


def test_gemini_live_calls_leave_thinking_to_the_model(monkeypatch):
    models = FakeModels()
    gemini_call(monkeypatch, models, effort=None)
    assert models.sent["config"].thinking_config is None


def test_every_output_schema_is_accepted_by_the_sdk():
    """response_schema refused the int enum of formality; the JSON schema path must take all four."""
    from google.genai import types

    from models import CareLabel, LiveView

    for output in (LlmAnalysis, LlmProposal, CareLabel, LiveView):
        types.GenerateContentConfig(response_mime_type="application/json", response_json_schema=output.model_json_schema())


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
    monkeypatch.setattr(llm, "PROVIDER", "gemini")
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
    assert timeouts[0] == round(llm.DEADLINE_S - llm.FALLBACK_RESERVE_S)
    assert timeouts[1] >= llm.MIN_RETRY_S
    assert waits == [llm.BACKOFF_S]


class FakeMessages:
    """Stands in for anthropic's client.messages: records the call, answers or raises."""

    def __init__(self, parsed=None, stop="end_turn", error=None):
        self.parsed, self.stop, self.error, self.sent = parsed, stop, error, {}

    def parse(self, **kwargs):
        self.sent.update(kwargs)
        if self.error:
            raise self.error
        return type("Message", (), {"stop_reason": self.stop, "parsed_output": self.parsed})()

    def create(self, **kwargs):
        return self.parse(**kwargs)


def anthropic_call(monkeypatch, messages: FakeMessages, model="claude-haiku-4-5", effort="low", images=()):
    monkeypatch.setattr(llm, "_anthropic_client", type("Client", (), {"messages": messages})())
    return llm._call_anthropic("system", "prompt", LlmProposal, model, effort, images, 5.0)


def test_haiku_gets_frames_first_the_pydantic_output_and_no_effort(monkeypatch):
    answer = LlmProposal(outfit=["g1"], rationale="Ταιριάζει.")
    messages = FakeMessages(parsed=answer)
    assert anthropic_call(monkeypatch, messages, images=[("image/jpeg", JPEG)]) == answer
    sent = messages.sent
    assert sent["model"] == "claude-haiku-4-5" and sent["output_format"] is LlmProposal and sent["timeout"] == 5.0
    assert [block["type"] for block in sent["messages"][0]["content"]] == ["image", "text"]
    assert "thinking" not in sent and "output_config" not in sent  # Haiku would reject them
    anthropic_call(monkeypatch, messages, model="claude-sonnet-5")
    assert messages.sent["output_config"] == {"effort": "low"}


def _status_error(status: int, message: str = "x"):
    import anthropic

    request = httpx.Request("POST", "https://api.anthropic.com/v1/messages")
    response = httpx.Response(status, request=request)
    body = {"type": "error", "error": {"type": "invalid_request_error", "message": message}}
    return anthropic.APIStatusError(message, response=response, body=body)


@pytest.mark.parametrize(
    ("status", "code"),
    [(529, ErrorCode.UPSTREAM_UNAVAILABLE), (429, ErrorCode.UPSTREAM_UNAVAILABLE), (401, ErrorCode.LLM_FAILED)],
)
def test_anthropic_errors_map_to_codes(monkeypatch, status, code):
    with pytest.raises(AiError) as caught:
        anthropic_call(monkeypatch, FakeMessages(error=_status_error(status)))
    assert caught.value.code == code
    assert caught.value.upstream.startswith(str(status))


def test_anthropic_refusal_and_cut_answers(monkeypatch):
    with pytest.raises(AiError) as caught:
        anthropic_call(monkeypatch, FakeMessages(stop="refusal"))
    assert caught.value.code == ErrorCode.LLM_FAILED
    with pytest.raises(llm.InvalidOutput):
        anthropic_call(monkeypatch, FakeMessages(stop="max_tokens"))


def test_the_provider_defaults_to_sonnet_with_haiku_for_live_and_fallback():
    assert llm.DEFAULTS["anthropic"] == ("claude-sonnet-5", "claude-haiku-4-5-20251001", "claude-haiku-4-5-20251001")


def test_a_missing_anthropic_key_is_a_clear_failure(monkeypatch):
    monkeypatch.setattr(llm, "_anthropic_client", None)
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    with pytest.raises(AiError) as caught:
        llm._call_anthropic("system", "prompt", LlmProposal, "claude-haiku-4-5", None, (), 5.0)
    assert (caught.value.code, caught.value.upstream) == (ErrorCode.LLM_FAILED, "no ANTHROPIC_API_KEY")


@pytest.mark.parametrize(
    ("error", "status"),
    [
        (None, "ok"),
        (_status_error(401, "invalid x-api-key"), "invalid_key"),
        (_status_error(400, "Your credit balance is too low to access the Anthropic API."), "no_credits"),
        (_status_error(404, "model: claude-haiku-x"), "model_not_found"),
        (_status_error(529, "Overloaded"), "busy"),
        (_status_error(400, "messages: something else"), "bad_request"),
    ],
)
def test_the_ai_check_names_what_is_wrong(monkeypatch, error, status):
    monkeypatch.setattr(llm, "PROVIDER", "anthropic")
    monkeypatch.setattr(llm, "_checked", None)
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-ant-api03-a-well-shaped-test-value")
    monkeypatch.setattr(llm, "_anthropic_client", type("Client", (), {"messages": FakeMessages(error=error)})())
    assert llm.check_ai() == status


def test_the_ai_check_without_a_key_and_its_one_minute_cache(monkeypatch):
    monkeypatch.setattr(llm, "PROVIDER", "anthropic")
    monkeypatch.setattr(llm, "_checked", None)
    monkeypatch.setattr(llm, "_anthropic_client", None)
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    assert llm.check_ai() == "no_key"
    monkeypatch.setenv("ANTHROPIC_API_KEY", "set-now")
    assert llm.check_ai() == "no_key"  # cached: the public endpoint costs at most a call a minute


def test_a_refusal_logs_the_providers_reason_not_the_request(monkeypatch, caplog):
    error = _status_error(400, "Your credit balance is too low to access the Anthropic API.")
    monkeypatch.setattr(llm, "PROVIDER", "anthropic")
    monkeypatch.setattr(llm, "_anthropic_client", type("Client", (), {"messages": FakeMessages(error=error)})())
    with caplog.at_level("INFO"), pytest.raises(AiError):
        llm.complete(system="s", prompt="the user's own words", output=LlmProposal, effort=None)
    assert "400 invalid_request_error: Your credit balance is too low" in caplog.text
    assert "the user's own words" not in caplog.text


@pytest.mark.parametrize(
    ("value", "status"),
    [
        ('"sk-ant-api03-abcdefghijklmnopqrstuvwxyz"', "malformed_key"),
        ("ANTHROPIC_API_KEY=sk-ant-api03-abcdefghijklmnopqrstuvwxyz", "malformed_key"),
        ("sk-ant-api03-abcdefghij\u200bklmnopqrstuvwxyz", "malformed_key"),  # a hidden zero-width space
        ("  sk-ant-api03-abcdefghijklmnopqrstuvwxyz \n", "ok"),  # spaces around are cut
    ],
)
def test_a_key_pasted_wrong_is_told_apart_from_a_rejected_one(monkeypatch, value, status):
    monkeypatch.setattr(llm, "PROVIDER", "anthropic")
    monkeypatch.setattr(llm, "_checked", None)
    monkeypatch.setattr(llm, "_anthropic_client", type("Client", (), {"messages": FakeMessages()})())
    monkeypatch.setenv("ANTHROPIC_API_KEY", value)
    assert llm.check_ai() == status


def test_the_key_hint_shows_only_what_the_console_shows(monkeypatch):
    monkeypatch.setattr(llm, "PROVIDER", "anthropic")
    key = "sk-ant-api03-Ss3" + "x" * 88 + "RQAA"
    monkeypatch.setenv("ANTHROPIC_API_KEY", key)
    assert llm.key_hint() == "sk-ant-api03-Ss3...RQAA, 108 characters"
    monkeypatch.delenv("ANTHROPIC_API_KEY")
    assert llm.key_hint() is None


def test_the_model_sees_the_front_then_the_back_and_says_the_side(client, replies, seen):
    replies.append({"garments": [raw_garment("center", score=STAIN_LIKELY_FROM, stain_side="back")], "frame_issues": []})
    body = client.post("/api/analyze", json={"images_b64": [JPEG], "back_images_b64": [PNG]}).json()
    assert seen[0]["images"] == [("image/jpeg", JPEG), ("image/png", PNG)]
    assert body["items"][0]["stain"]["side"] == "back"


def test_without_the_back_no_stain_can_be_on_the_back(client, replies):
    replies.append({"garments": [raw_garment("center", score=STAIN_LIKELY_FROM, stain_side="back")], "frame_issues": []})
    body = client.post("/api/analyze", json={"images_b64": [JPEG]}).json()
    assert body["items"][0]["stain"]["side"] == "front"


def test_garments_named_while_filming_keep_their_numbers(client, replies, seen):
    named = [
        {"number": 1, "category": "jeans", "color": "σκούρο μπλε"},
        {"number": 2, "category": "shoes", "color": "λευκά"},
    ]
    replies.append({"garments": [
        raw_garment("top-left", "tshirt"),  # new: after the named ones, whatever its zone
        raw_garment("bottom-right", "shoes", seen_as=2),
        raw_garment("center", "jeans", seen_as=1),
    ], "frame_issues": []})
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

    replies.append({"garments": [
        raw_garment("top-left", score=STAIN_LIKELY_FROM),  # the model gave no tip
        raw_garment("top-right", score=STAIN_LIKELY_FROM, cleaning_tip="Κρύο νερό από την ανάποδη."),
        raw_garment("center", score=0.0, cleaning_tip="Τίποτα."),  # no stain, no tip
    ], "frame_issues": []})
    items = client.post("/api/analyze", json={"images_b64": [JPEG], "lang": "el"}).json()["items"]
    assert [g.get("cleaning_tip") for g in items] == [FALLBACK_TIP["el"], "Κρύο νερό από την ανάποδη.", None]


def test_a_request_the_main_model_rejects_goes_to_the_fallback_model(client, replies, seen):
    rejected = AiError(ErrorCode.LLM_FAILED, "400 invalid_request_error: something about the request")
    replies += [rejected, {"outfit": ["g2", "g4", "g5"], "rationale": "Ταιριάζει για καφέ."}]
    body = client.post("/api/recommend", json={"occasion": "καφές", "inventory": INVENTORY}).json()
    assert body["rationale"] == "Ταιριάζει για καφέ."  # the model's, not the rules' fallback
    assert [call["model"] for call in seen] == [llm.MODEL, llm.FALLBACK_MODEL]


def test_other_failures_are_not_retried(client, replies, seen):
    replies += [AiError(ErrorCode.LLM_FAILED, "401 authentication_error: invalid x-api-key")]
    client.post("/api/recommend", json={"occasion": "καφές", "inventory": INVENTORY})
    assert len(seen) == 1
