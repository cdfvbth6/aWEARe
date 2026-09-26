import re
from pathlib import Path

import pytest
from pydantic import ValidationError

from models import (
    MAX_CLOSEUP_B64_CHARS,
    MAX_FRAMES,
    MAX_IMAGES_B64_CHARS,
    MAX_NAME_CHARS,
    MAX_SCAN_FRAMES,
    MAX_SEEN,
    MAX_STAIN_MARKS,
    STAIN_GRID,
    DetectedGarment,
    Garment,
    Inventory,
    assign_ids,
)

CAMERA_CONFIG = Path(__file__).resolve().parents[2] / "web" / "src" / "camera" / "config.ts"


def detected(zone: str, category: str = "shirt", **extra) -> dict:
    return {
        "category": category,
        "color": "μαύρο",
        "color_family": "black",
        "pattern": "solid",
        "fabric": "cotton",
        "formality": 3,
        "tactile_cue": "κουμπιά",
        "zone": zone,
        "condition": [],
        "stain": {"level": "none"},
        **extra,
    }


def test_a_name_is_kept_only_for_other_and_only_when_short():
    named = DetectedGarment.model_validate(detected("center", category="other", name=" γυαλιά ηλίου "))
    assert named.name == "γυαλιά ηλίου"
    assert DetectedGarment.model_validate(detected("center", category="socks", name="κάλτσες")).name is None
    long_name = "x" * (MAX_NAME_CHARS + 1)
    assert DetectedGarment.model_validate(detected("center", category="other", name=long_name)).name is None


def test_unknown_category_and_pattern_become_other():
    garment = DetectedGarment.model_validate(detected("center", category="kimono", pattern="tie-dye"))
    assert garment.category == "other"
    assert garment.pattern == "other"


def test_unknown_frame_issues_are_dropped():
    inventory = Inventory.model_validate({"items": [], "frame_issues": ["blurry", "cosmic_rays"]})
    assert inventory.frame_issues == ["blurry"]


def test_inventory_has_no_stored_count():
    assert "count" not in Inventory.model_fields


def test_ids_follow_reading_order_and_are_stable():
    raw = [detected("bottom-right", "shoes"), detected("top-left", "shirt"), detected("center", "jacket")]
    first = assign_ids([DetectedGarment.model_validate(g) for g in raw])
    second = assign_ids([DetectedGarment.model_validate(g) for g in raw])
    assert [(g.id, g.zone.value) for g in first] == [("g1", "top-left"), ("g2", "center"), ("g3", "bottom-right")]
    assert first == second


def test_ids_from_the_model_are_discarded():
    garments = [DetectedGarment.model_validate(detected("top-left", id="shirt-7"))]
    assert [g.id for g in assign_ids(garments)] == ["g1"]


def test_garment_needs_an_id():
    with pytest.raises(ValidationError):
        Garment.model_validate(detected("center"))


def test_the_camera_sends_what_analyze_accepts():
    """The camera's frame count and upload budget (web) must fit the contract's limits (here)."""
    config = CAMERA_CONFIG.read_text(encoding="utf-8")

    def constant(name: str) -> int:
        return int(re.search(rf"export const {name} = ([\d_]+);", config).group(1))

    assert 1 <= constant("FRAMES_SENT") <= MAX_FRAMES
    # Front, back and the scan frames in one request.
    scan = constant("SCAN_FRAMES_SENT") * constant("SCAN_FRAME_MAX_B64_CHARS")
    assert 2 * constant("MAX_UPLOAD_B64_CHARS") + scan <= MAX_IMAGES_B64_CHARS
    assert 1 <= constant("SCAN_FRAMES_SENT") <= MAX_SCAN_FRAMES
    assert constant("MAX_SEEN") == MAX_SEEN  # the web numbers garments within what the api takes
    assert constant("STAIN_GRID") == STAIN_GRID  # the web draws the grid the prompt describes
    assert constant("CLOSEUP_MAX_B64_CHARS") == MAX_CLOSEUP_B64_CHARS  # the stain close-up fits /api/stain
    assert constant("STAIN_MARKS_MAX") == MAX_STAIN_MARKS  # the web sends no more stain marks than the api takes


def test_care_label_drops_unknown_symbols_and_unprinted_temperatures():
    from models import CareLabel

    label = CareLabel.model_validate({"readable": True, "wash_temp_c": 33, "symbols": ["iron_low", "spin_dry"]})
    assert label.symbols == ["iron_low"]
    assert label.wash_temp_c is None  # 33 °C is never printed on a label: a misread
    assert CareLabel.model_validate({"readable": True, "wash_temp_c": 40, "symbols": []}).wash_temp_c == 40

def test_unknown_conditions_are_dropped():
    garment = DetectedGarment.model_validate(detected("center", condition=["wrinkled", "sparkly", "inside_out"]))
    assert garment.condition == ["wrinkled", "inside_out"]


def test_unknown_colour_family_counts_as_strong_and_unknown_fabric_as_other():
    garment = DetectedGarment.model_validate(detected("center", color_family="gold", fabric="vinyl"))
    assert garment.color_family == "multi"
    assert garment.fabric == "other"
