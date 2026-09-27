"""The demo lays out exactly three garments: another count is asked again, never invented or missed."""

import base64

from ai import analyze, llm
from ai.analyze import analyze_frames
from models import AnalyzeRequest

JPEG = base64.b64encode(b"\xff\xd8\xff\xe0" + b"\0" * 32).decode()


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


def test_four_garments_are_asked_again_and_the_prompt_says_three(monkeypatch):
    monkeypatch.setattr(analyze, "EXPECTED_GARMENTS", 3)
    prompts, replies = (
        [],
        [
            {"garments": [garment(z) for z in ("top-left", "center", "mid-right", "bottom-left")], "frame_issues": []},
            {"garments": [garment(z) for z in ("mid-left", "center", "mid-right")], "frame_issues": []},
        ],
    )

    def fake(system, prompt, output, model, effort, images, timeout):
        prompts.append(prompt)
        return output.model_validate(replies.pop(0))

    monkeypatch.setattr(llm, "_call", fake)
    inventory = analyze_frames(AnalyzeRequest(images_b64=[JPEG], lang="en"))
    assert len(inventory.items) == 3 and len(prompts) == 2
    assert "Exactly 3 garments are laid out" in prompts[0]


def test_the_pitch_layout_is_one_top_and_one_bottom_and_two_tops_are_asked_again(monkeypatch):
    monkeypatch.setattr(analyze, "DEMO_LAYOUT", True)
    jeans = {**garment("mid-right"), "category": "jeans"}
    prompts, replies = (
        [],
        [
            {"garments": [garment("mid-left"), garment("mid-right")], "frame_issues": []},  # two tops
            {"garments": [garment("mid-left"), jeans], "frame_issues": []},
        ],
    )

    def fake(system, prompt, output, model, effort, images, timeout):
        prompts.append(prompt)
        return output.model_validate(replies.pop(0))

    monkeypatch.setattr(llm, "_call", fake)
    inventory = analyze_frames(AnalyzeRequest(images_b64=[JPEG], lang="en"))
    assert sorted(g.category for g in inventory.items) == ["jeans", "tshirt"] and len(prompts) == 2
    assert "one top" in prompts[0] and "one bottom" in prompts[0]


def test_a_second_answer_with_a_garment_too_many_is_kept_not_refused(monkeypatch):
    monkeypatch.setattr(analyze, "DEMO_LAYOUT", True)
    jeans = {**garment("mid-right"), "category": "jeans"}
    bag = {**garment("bottom-left"), "category": "bag"}
    three = {"garments": [garment("mid-left"), jeans, bag], "frame_issues": []}
    replies = [three, three]  # the same garment too many, twice
    monkeypatch.setattr(llm, "_call", lambda *args: args[2].model_validate(replies.pop(0)))
    inventory = analyze_frames(AnalyzeRequest(images_b64=[JPEG], lang="en"))
    assert sorted(g.category for g in inventory.items) == ["jeans", "tshirt"]  # the top and the bottom, no error
    assert replies == []
