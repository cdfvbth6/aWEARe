"""The close-up eval's photo, labels and scoring: no network, no model."""

import base64
import io
from pathlib import Path

from PIL import Image

from ai import eval_stain_closeup as ev
from ai.stain_dataset import Box
from models import StainSpot


def test_yolo_boxes_become_top_left_boxes_inside_the_photo(tmp_path):
    label = tmp_path / "1.txt"
    label.write_text("0 0.5 0.5 0.2 0.4\n0 0.05 0.5 0.2 0.2\n", encoding="utf-8")
    boxes = ev.yolo_boxes(label)
    assert (round(boxes[0].x, 3), round(boxes[0].y, 3), round(boxes[0].w, 3), round(boxes[0].h, 3)) == (
        0.4,
        0.3,
        0.2,
        0.4,
    )
    assert boxes[1].x == 0.0  # clipped to the photo
    assert ev.yolo_boxes(tmp_path / "missing.txt") == []


def test_the_close_up_is_sent_as_the_app_sends_it(tmp_path):
    photo = tmp_path / "big.jpg"
    Image.new("RGB", (4000, 3000), "white").save(photo)
    sent = Image.open(io.BytesIO(base64.b64decode(ev.with_grid(photo))))
    assert sent.format == "JPEG" and max(sent.size) == ev.LONG_EDGE
    assert sent.getpixel((sent.width // 5 + 3, sent.height // 2))[0] < 128  # the dark edge of a grid line


def test_score_detection_and_where_it_points():
    box = Box(x=0.0, y=0.0, w=0.2, h=0.2)  # cell 1
    samples = [
        ev.Sample(Path("a.jpg"), True, [box]),
        ev.Sample(Path("b.jpg"), True, [box]),
        ev.Sample(Path("c.jpg"), False, []),
        ev.Sample(Path("d.jpg"), False, []),
    ]
    spot = lambda cell: StainSpot(
        cell=cell, kind="μελάνι" if cell else None, cleaning_tip="Κρύο νερό." if cell else None
    )
    metrics = ev.score(samples, [spot(1), spot(13), spot(None), None])
    assert metrics["recall"] == 1.0 and metrics["specificity"] == 1.0 and metrics["auroc"] == 1.0
    assert metrics["hit"] == 0.5 and metrics["near"] == 0.5  # cell 13, the middle, is far from cell 1
    assert metrics["answered"] == 0.75
    assert metrics["unsafe_tips"] == 0.0
