"""The second look at each stain (ai/stain_check.py), with a fake model: no network, no key."""

import base64
import io
import time

import pytest
from PIL import Image as Picture

from ai import llm, stain_check
from ai.schemas import FALLBACK_TIP
from models import AnalyzeRequest, DetectedGarment, Stain, StainMark
from tests.samples import load_fixtures

JPEG = base64.b64encode(b"\xff\xd8\xff\xe0" + b"\0" * 32).decode()  # not a picture Pillow can read
BASE = load_fixtures().inventory.items[0]


def garment(zone: str, level: str = "none", location: str | None = None) -> DetectedGarment:
    tip = "Κρύο νερό." if level != "none" else None
    return BASE.model_copy(update={"zone": zone, "stain": Stain(level=level, location=location), "cleaning_tip": tip})


@pytest.fixture
def answers(monkeypatch):
    """What the second look answers, per garment colour and zone in its prompt order; and what it was asked."""
    asked: list[dict] = []
    verdicts: list = []

    def fake(system, prompt, output, model, effort, images, timeout):
        asked.append({"system": system, "prompt": prompt, "images": list(images), "effort": effort})
        verdict = verdicts.pop(0)
        if isinstance(verdict, Exception):
            raise verdict
        return output.model_validate({"seen": "something", "verdict": verdict})

    monkeypatch.setattr(llm, "_call", fake)
    return verdicts, asked


def check(garments, *, marks=(), back=(), seconds=25.0):
    request = AnalyzeRequest(images_b64=[JPEG, JPEG], stain_marks=list(marks), lang="el")
    front = [("image/jpeg", JPEG)] * 2
    return stain_check.check_stains(garments, request, front, list(back), deadline=time.monotonic() + seconds)


def test_a_stain_seen_again_stays_and_a_look_alike_is_dropped(answers):
    verdicts, _ = answers
    verdicts.append("stain")
    kept = check([garment("mid-left", "likely", "στο μανίκι")])[0]
    assert kept.stain.level == "likely" and kept.cleaning_tip == "Κρύο νερό."
    for look_alike in ("print", "fold_or_shadow", "glare", "texture", "lint", "damage", "nothing"):
        verdicts.append(look_alike)
        dropped = check([garment("mid-left", "possible", "στο μανίκι")])[0]
        assert dropped.stain.level == "none" and dropped.cleaning_tip is None and dropped.stain.location is None, (
            look_alike
        )


def test_the_question_is_neutral_and_names_what_looks_like_a_stain(answers):
    verdicts, asked = answers
    verdicts.append("stain")
    check([garment("center", "likely", "στον γιακά")])
    assert "The spot: στον γιακά." in asked[0]["prompt"]
    assert "often wrong" in asked[0]["system"] and "fold_or_shadow" in asked[0]["system"]
    assert len(asked[0]["images"]) == 2 and asked[0]["effort"] == stain_check.EFFORT  # both frames, a moment apart


def test_a_look_that_fails_or_cannot_see_the_spot_keeps_what_the_analysis_said(answers):
    verdicts, _ = answers
    verdicts += [llm.AiError(llm.ErrorCode.UPSTREAM_UNAVAILABLE), "not_in_view"]
    assert check([garment("center", "likely")])[0].stain.level == "likely"
    assert check([garment("center", "likely")])[0].stain.level == "likely"


def test_no_stain_and_no_mark_means_no_second_look(answers):
    _, asked = answers
    garments = [garment("mid-left"), garment("center"), garment("mid-right")]
    assert check(garments) == garments and asked == []


def test_no_second_look_without_time_for_it(answers):
    _, asked = answers
    garments = [garment("center", "likely")]
    assert check(garments, seconds=stain_check.MIN_S - 1) == garments and asked == []


def test_a_sure_mark_becomes_a_possible_stain_only_if_the_second_look_sees_one(answers):
    verdicts, asked = answers
    mark = StainMark(side="front", zone="top-left", score=0.95)
    verdicts.append("stain")
    found = check([garment("top-left")], marks=[mark])[0]
    assert found.stain.level == "possible" and found.cleaning_tip == FALLBACK_TIP["el"]
    assert "its upper part" in asked[0]["prompt"]
    for verdict in ("print", llm.AiError(llm.ErrorCode.TIMEOUT), "not_in_view"):
        verdicts.append(verdict)
        assert check([garment("top-left")], marks=[mark])[0].stain.level == "none"  # the detector alone never


def test_every_stain_is_looked_at_on_its_own_side(answers):
    verdicts, asked = answers
    verdicts += ["stain", "print"]
    back_frame = ("image/png", base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"\0" * 8).decode())
    garments = [
        garment("mid-left", "likely").model_copy(update={"stain": Stain(level="likely", side="back")}),
        garment("mid-right"),
    ]
    marks = [StainMark(side="front", zone="mid-right", score=0.9)]
    check(garments, marks=marks, back=[back_frame])
    sides = sorted(call["images"][0][0] for call in asked)
    assert sides == ["image/jpeg", "image/png"]  # the back's stain on the back frames, the mark on the front


def picture(width: int, height: int) -> str:
    out = io.BytesIO()
    Picture.new("RGB", (width, height), (200, 180, 160)).save(out, "JPEG")
    return base64.b64encode(out.getvalue()).decode()


@pytest.mark.parametrize(
    ("zone", "left", "right"), [("mid-left", 0, 667), ("center", 400, 1200), ("bottom-right", 933, 1600)]
)
def test_the_crop_is_the_garments_column_with_a_margin(zone, left, right):
    from models import Zone

    media_type, data = stain_check.crop(("image/jpeg", picture(1600, 900)), Zone(zone))
    with Picture.open(io.BytesIO(base64.b64decode(data))) as cropped:
        assert media_type == "image/jpeg" and cropped.size == (right - left, 900)


def test_a_frame_pillow_cannot_read_goes_as_it_came():
    from models import Zone

    assert stain_check.crop(("image/jpeg", JPEG), Zone("center")) == ("image/jpeg", JPEG)


def test_a_hole_is_looked_at_again_too_and_one_not_seen_again_is_dropped(answers):
    verdicts, asked = answers
    holed = garment("mid-left").model_copy(update={"damage": "τρύπα στον αγκώνα"})
    verdicts.append("nothing")
    assert check([holed])[0].damage is None  # imagined: the garment can go out again
    verdicts.append("damage")
    assert check([holed])[0].damage == "τρύπα στον αγκώνα"
    assert "The spot: τρύπα στον αγκώνα." in asked[-1]["prompt"]
