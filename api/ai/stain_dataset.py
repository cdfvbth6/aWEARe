"""Stain close-ups of our own clothes, labelled on the web dataset page (web/src/camera/dev/stain.html).

Each sample is three files in api/tests/fixtures/stains/: the raw close-up, the same frame with the grid drawn
on it (what the app sends to /api/stain), and a label JSON:
  {"image": "stain-1.jpg", "grid_image": "stain-1-grid.jpg", "width": 1280, "height": 960,
   "category": "shirt", "color": "γαλάζιο", "stains": [{"x": 0.41, "y": 0.22, "w": 0.08, "h": 0.06}]}
Boxes are 0 to 1 across the image; no boxes means a clean close-up (for false alarms).

It feeds `python -m ai.eval_stain` (how often the model finds the right cell) and, exported with
`python -m ai.stain_dataset coco OUT`, the stain detector of our own (MediaPipe Model Maker, Roboflow).
"""

import argparse
import json
import shutil
from pathlib import Path

from pydantic import BaseModel, Field

from models import STAIN_GRID, Category

FIXTURES = Path(__file__).resolve().parent.parent / "tests" / "fixtures" / "stains"


class Box(BaseModel):
    x: float = Field(ge=0, le=1)
    y: float = Field(ge=0, le=1)
    w: float = Field(gt=0, le=1)
    h: float = Field(gt=0, le=1)


class StainSample(BaseModel):
    image: str
    grid_image: str
    width: int = Field(gt=0)
    height: int = Field(gt=0)
    category: Category = Category.OTHER
    color: str = ""
    stains: list[Box]


def load(folder: Path = FIXTURES) -> list[StainSample]:
    return [
        StainSample.model_validate_json(path.read_text(encoding="utf-8")) for path in sorted(folder.glob("*.json"))
    ]


def cells(box: Box, grid: int = STAIN_GRID) -> set[int]:
    """The grid cells (1 to grid², row by row from the top left) that the box touches."""
    first_col, last_col = int(box.x * grid), min(grid - 1, int((box.x + box.w) * grid - 1e-9))
    first_row, last_row = int(box.y * grid), min(grid - 1, int((box.y + box.h) * grid - 1e-9))
    return {
        row * grid + col + 1
        for row in range(min(first_row, grid - 1), last_row + 1)
        for col in range(min(first_col, grid - 1), last_col + 1)
    }


def to_coco(samples: list[StainSample]) -> dict:
    """COCO detection labels for the raw images. Id 0 is the background, as MediaPipe Model Maker expects."""
    images, annotations = [], []
    for image_id, sample in enumerate(samples, start=1):
        images.append({"id": image_id, "file_name": sample.image, "width": sample.width, "height": sample.height})
        for box in sample.stains:
            w, h = box.w * sample.width, box.h * sample.height
            annotations.append({
                "id": len(annotations) + 1,
                "image_id": image_id,
                "category_id": 1,
                "bbox": [box.x * sample.width, box.y * sample.height, w, h],
                "area": w * h,
                "iscrowd": 0,
            })
    categories = [{"id": 0, "name": "background"}, {"id": 1, "name": "stain"}]
    return {"images": images, "annotations": annotations, "categories": categories}


def export_coco(out: Path, folder: Path = FIXTURES) -> int:
    """Writes OUT/images/*.jpg and OUT/labels.json, the layout Model Maker 0.2.1.4's `Dataset.from_coco_folder`
    reads (its online guide says data/, but the code reads images/). Returns the count."""
    samples = load(folder)
    (out / "images").mkdir(parents=True, exist_ok=True)
    for sample in samples:
        shutil.copy2(folder / sample.image, out / "images" / sample.image)
    (out / "labels.json").write_text(json.dumps(to_coco(samples), ensure_ascii=False, indent=1), encoding="utf-8")
    return len(samples)


def main() -> None:
    parser = argparse.ArgumentParser(description="Export the stain close-ups for training a detector.")
    parser.add_argument("command", choices=["coco"])
    parser.add_argument("out", type=Path, help="folder to write images/ and labels.json into")
    args = parser.parse_args()
    count = export_coco(args.out)
    print(f"{count} close-ups exported to {args.out}")  # noqa: T201  command-line report, not a log


if __name__ == "__main__":
    main()
