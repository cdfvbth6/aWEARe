"""The stain dataset tools and eval, with a fake model: no network, no key, no real photos."""

import json

from ai import eval_stain, stain
from ai.stain_dataset import Box, StainSample, cells, export_coco, to_coco
from models import StainSpot


def sample(name: str, *boxes: Box) -> StainSample:
    return StainSample(image=f"{name}.jpg", grid_image=f"{name}-grid.jpg", width=1000, height=500, stains=list(boxes))


def test_cells_are_the_grid_cells_a_box_touches():
    assert cells(Box(x=0.41, y=0.22, w=0.08, h=0.06)) == {8}  # inside one cell
    assert cells(Box(x=0.35, y=0.0, w=0.1, h=0.1)) == {2, 3}  # across a line
    assert cells(Box(x=0.2, y=0.2, w=0.2, h=0.2)) == {7}  # exactly one cell, edges included
    assert cells(Box(x=0.9, y=0.9, w=0.1, h=0.1)) == {25}


def test_coco_has_pixel_boxes_and_a_background_category():
    coco = to_coco([sample("a", Box(x=0.5, y=0.5, w=0.1, h=0.2)), sample("clean")])
    assert [image["file_name"] for image in coco["images"]] == ["a.jpg", "clean.jpg"]
    assert coco["annotations"] == [
        {"id": 1, "image_id": 1, "category_id": 1, "bbox": [500.0, 250.0, 100.0, 100.0], "area": 10000.0, "iscrowd": 0}
    ]
    assert coco["categories"][0] == {"id": 0, "name": "background"}


def test_export_writes_model_makers_folder(tmp_path):
    source, out = tmp_path / "stains", tmp_path / "coco"
    source.mkdir()
    for name in ("a.jpg", "a-grid.jpg"):
        (source / name).write_bytes(b"\xff\xd8\xff")
    (source / "a.json").write_text(sample("a", Box(x=0.1, y=0.1, w=0.1, h=0.1)).model_dump_json(), encoding="utf-8")
    assert export_coco(out, source) == 1
    assert (out / "images" / "a.jpg").exists()  # Model Maker 0.2.1.4 reads the images from images/
    assert len(json.loads((out / "labels.json").read_text(encoding="utf-8"))["annotations"]) == 1


def test_eval_scores_hits_near_misses_and_false_alarms(monkeypatch, tmp_path):
    for name in ("hit", "near", "missed", "clean"):
        (tmp_path / f"{name}-grid.jpg").write_bytes(b"\xff\xd8\xff")
    samples = [
        sample("hit", Box(x=0.41, y=0.22, w=0.08, h=0.06)),  # cell 8
        sample("near", Box(x=0.41, y=0.22, w=0.08, h=0.06)),
        sample("missed", Box(x=0.41, y=0.22, w=0.08, h=0.06)),
        sample("clean"),
    ]
    answers = [8, 14, None, 1]  # in sample order; 14 is diagonal to 8
    monkeypatch.setattr(stain, "locate_stain", lambda _: StainSpot(cell=answers.pop(0), kind=None, cleaning_tip=None))
    assert eval_stain.score(samples, tmp_path) == {"hit": 1 / 3, "near": 2 / 3, "missed": 1 / 3, "false_alarm": 1.0}


def test_near_means_within_one_cell():
    assert eval_stain.near(14, {8}) and eval_stain.near(8, {8}) and not eval_stain.near(20, {8})
