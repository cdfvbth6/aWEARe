"""Version 2's garment detector (api4.ai), with a fake HTTP call: no network, no key."""

import base64

import httpx
import pytest

from ai import detector, llm
from ai.analyze import analyze_frames
from models import AnalyzeRequest, Zone

JPEG = base64.b64encode(b"\xff\xd8\xff\xe0" + b"\0" * 32).decode()
# The shape of api4.ai's answer: results[0].entities[0].objects[], each a box and its classes.
ANSWER = {
    "results": [
        {
            "entities": [
                {
                    "objects": [
                        {"box": [0.05, 0.05, 0.2, 0.2], "entities": [{"classes": {"shirt": 0.97, "top": 0.4}}]},
                        {"box": [0.4, 0.7, 0.2, 0.25], "entities": [{"classes": {"jeans": 0.9}}]},
                        {"box": [0.7, 0.4, 0.1, 0.1], "entities": [{"classes": {"hat": 0.3}}]},  # too unsure
                        {"entities": [{"classes": {"scarf": 0.8}}]},  # no box: kept, with no zone
                    ]
                }
            ]
        }
    ]
}


@pytest.fixture
def api4ai(monkeypatch):
    """Turns version 2 on with a test key; returns the calls made."""
    monkeypatch.setenv("FASHION_DETECTOR", "api4ai")
    monkeypatch.setenv("API4AI_KEY", "test-key")
    monkeypatch.delenv("RAPIDAPI_KEY", raising=False)
    return []


def answer_with(monkeypatch, calls, reply):
    def post(url, headers, files, timeout):
        calls.append({"url": url, "headers": headers, "timeout": timeout})
        if isinstance(reply, Exception):
            raise reply
        return httpx.Response(200, json=reply, request=httpx.Request("POST", url))

    monkeypatch.setattr(detector.httpx, "post", post)


def test_the_answer_becomes_labels_scores_and_zones():
    assert detector.parse(ANSWER) == [
        detector.Detection("shirt", 0.97, Zone.TOP_LEFT),
        detector.Detection("jeans", 0.9, Zone.BOTTOM_CENTER),
        detector.Detection("scarf", 0.8, None),
    ]
    assert detector.parse({"results": []}) == [] and detector.parse({}) == []


def test_version_2_is_on_only_with_the_switch_and_a_key(monkeypatch):
    monkeypatch.delenv("API4AI_KEY", raising=False)
    monkeypatch.delenv("RAPIDAPI_KEY", raising=False)
    monkeypatch.setenv("FASHION_DETECTOR", "api4ai")
    assert not detector.enabled()
    monkeypatch.setenv("RAPIDAPI_KEY", "rapid")
    assert detector.enabled()
    monkeypatch.delenv("FASHION_DETECTOR")
    assert not detector.enabled()


def test_the_frame_goes_to_api4ai_with_the_key(monkeypatch, api4ai):
    answer_with(monkeypatch, api4ai, ANSWER)
    assert [d.label for d in detector.detect("image/jpeg", JPEG)] == ["shirt", "jeans", "scarf"]
    assert api4ai == [
        {"url": "https://api4ai.cloud/fashion/v2/results", "headers": {"X-API-KEY": "test-key"}, "timeout": 5.0}
    ]


@pytest.mark.parametrize("reply", [httpx.ReadTimeout("slow"), httpx.ConnectError("offline"), {"unexpected": 1}])
def test_a_failed_or_slow_detector_gives_no_hints(monkeypatch, api4ai, reply):
    answer_with(monkeypatch, api4ai, reply)
    assert detector.detect("image/jpeg", JPEG) == []


def test_the_hints_go_into_the_analysis_prompt_only_in_version_2(monkeypatch, api4ai):
    prompts: list[str] = []

    def fake(system, prompt, output, model, effort, images, timeout):
        prompts.append(prompt)
        return output.model_validate({"garments": [], "frame_issues": []})

    monkeypatch.setattr(llm, "_call", fake)
    answer_with(monkeypatch, api4ai, ANSWER)
    analyze_frames(AnalyzeRequest(images_b64=[JPEG]))
    assert "shirt 0.97 at top-left; jeans 0.90 at bottom-center; scarf 0.80" in prompts[0]
    monkeypatch.delenv("FASHION_DETECTOR")
    analyze_frames(AnalyzeRequest(images_b64=[JPEG]))
    assert "detector" not in prompts[1] and len(api4ai) == 1


def test_the_phones_stain_marks_never_go_into_the_analysis_prompt(monkeypatch):
    prompts: list[str] = []

    def fake(system, prompt, output, model, effort, images, timeout):
        prompts.append(prompt)
        return output.model_validate({"garments": [], "frame_issues": []})

    monkeypatch.setattr(llm, "_call", fake)
    monkeypatch.delenv("FASHION_DETECTOR", raising=False)
    marks = [{"side": "front", "zone": "top-left", "score": 0.92}]
    analyze_frames(AnalyzeRequest(images_b64=[JPEG], back_images_b64=[JPEG], stain_marks=marks))
    assert "detector" not in prompts[0] and "top-left" not in prompts[0]  # a suggested stain is too easily "seen"


def test_only_a_sure_mark_on_the_one_garment_the_model_saw_unstained_is_looked_at_again():
    from ai.schemas import STAIN_MARK_SURE_FROM, marked
    from models import DetectedGarment, Stain, StainMark
    from tests.samples import load_fixtures

    base = load_fixtures().inventory.items[0]

    def garment(zone: str, level: str = "none") -> DetectedGarment:
        return base.model_copy(update={"zone": zone, "stain": Stain(level=level), "cleaning_tip": None})

    clothes = [garment("top-left"), garment("center", "likely"), garment("bottom-left"), garment("bottom-left")]
    marks = [
        StainMark(side="front", zone="top-left", score=STAIN_MARK_SURE_FROM),  # the model saw nothing: look again
        StainMark(side="front", zone="center", score=0.95),  # the model's own stain is looked at anyway
        StainMark(side="front", zone="bottom-left", score=0.95),  # two garments there: which one? left alone
        StainMark(side="back", zone="top-left", score=0.95),  # no back frames: ignored
        StainMark(side="front", zone="top-left", score=0.6),  # not sure enough
    ]
    assert list(marked(clothes, marks, back_seen=False)) == [0]
    assert marked(clothes, marks[-1:], back_seen=False) == {}
