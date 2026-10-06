"""The demo lays out exactly three garments a photo: another count is asked again, never invented or missed."""

import base64

import pytest

from ai import analyze, llm
from ai.analyze import analyze_frames
from models import AnalyzeRequest

JPEG = base64.b64encode(b"\xff\xd8\xff\xe0" + b"\0" * 32).decode()
ZONES = ("mid-left", "center", "mid-right", "bottom-left")


def garment(zone: str) -> dict:
    return {
        "cues": ["crew neck"],
        "category": "tshirt",
        "color": "white",
        "color_family": "white",
        "pattern": "solid",
        "fabric": "cotton",
        "formality": 2,
        "wear": ["casual"],
        "tactile_cue": "soft jersey",
        "zone": zone,
        "condition": [],
        "from_left": 1,
        "stain_score": 0.0,
        "cleaning_tip": "",
    }


def answer(count: int) -> dict:
    return {"garments": [garment(zone) for zone in ZONES[:count]], "frame_issues": []}


@pytest.fixture
def three(monkeypatch):
    monkeypatch.setattr(analyze, "EXPECTED_GARMENTS", 3)


def model(monkeypatch, *replies: dict) -> list[str]:
    """The model answers `replies` in order; returns the prompts it was given."""
    prompts, left = [], list(replies)

    def fake(system, prompt, output, model, effort, images, timeout):
        prompts.append(prompt)
        return output.model_validate(left.pop(0))

    monkeypatch.setattr(llm, "_call", fake)
    return prompts


def test_four_garments_are_asked_again_and_the_prompt_says_three(three, monkeypatch):
    prompts = model(monkeypatch, answer(4), answer(3))
    inventory = analyze_frames(AnalyzeRequest(images_b64=[JPEG], lang="en"))
    assert len(inventory.items) == 3 and len(prompts) == 2
    assert "Exactly 3 garments are laid out: list exactly 3." in prompts[0]


def test_the_prompt_names_no_kind_and_no_colour(three, monkeypatch):
    prompts = model(monkeypatch, answer(3))
    analyze_frames(AnalyzeRequest(images_b64=[JPEG], lang="en"))
    count = analyze.count_line()
    assert count in prompts[0] and not any(word in count for word in ("top", "bottom", "white", "colour", "color"))


def test_a_second_answer_with_a_garment_too_many_keeps_the_first_three(three, monkeypatch):
    prompts = model(monkeypatch, answer(4), answer(4))  # the same garment too many, twice
    inventory = analyze_frames(AnalyzeRequest(images_b64=[JPEG], lang="en"))
    assert sorted(g.zone.value for g in inventory.items) == sorted(ZONES[:3]) and len(prompts) == 2  # no error


def test_a_second_answer_with_too_few_is_kept_none_invented(three, monkeypatch):
    model(monkeypatch, answer(2), answer(2))
    assert len(analyze_frames(AnalyzeRequest(images_b64=[JPEG], lang="en")).items) == 2


def test_without_a_count_the_model_counts(monkeypatch):
    prompts = model(monkeypatch, answer(4))
    assert len(analyze_frames(AnalyzeRequest(images_b64=[JPEG], lang="en")).items) == 4
    assert len(prompts) == 1 and "Exactly" not in prompts[0]
