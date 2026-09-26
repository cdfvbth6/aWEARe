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
