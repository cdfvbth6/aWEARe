"""How well stain pointing sees a stain on a close-up (/api/stain), and whether its tips are safe. Costs real API
calls, one per photo. Needs Pillow (requirements-dev.txt) to draw the grid.

Photos in the layout of the Fabric Stain Dataset (Kaggle, priemshpathirana/fabric-stain-dataset, CC0): close-ups
of fabric in images/{stain,defect_free}/N.jpg with their stain boxes in annotations/{stain,defect_free}/N.txt
(YOLO: class, centre x, centre y, width, height, 0 to 1). Keep it outside the repo. Each photo is sent as the app
sends a close-up: at most MAX_LONG_EDGE, with the numbered STAIN_GRID grid drawn as web/src/camera/grid.ts does.

Run from api/:  python -m ai.eval_stain_closeup --dataset ../../datasets/fabric-stain --per-class 60
                  --api https://aweare-api.vercel.app --save ../../datasets/closeup-answers.json
Prints the AUROC of "a cell was given" against "the photo has a stain" (95% bootstrap interval), how often a
stained photo got a cell (recall) and a clean one got none (specificity), how often that cell touches the stain
(hit) or is at most one cell away (near), and the tips that break a safety rule (eval_stain_level.tip_problems).
"""

import argparse
import base64
import io
import json
import random
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import NamedTuple

import httpx
from PIL import Image, ImageDraw, ImageFont

from ai import eval_occasion as common
from ai import llm, stain
from ai.eval_stain import near
from ai.eval_stain_level import tip_problems
from ai.stain_dataset import Box, cells
from models import MAX_CLOSEUP_B64_CHARS, STAIN_GRID, Garment, Stain, StainLevel, StainRequest, StainSpot

# The app's close-ups: MAX_LONG_EDGE in web/src/camera/config.ts.
LONG_EDGE = 1280
JPEG_QUALITY = 88
# What the close-up is said to be: the dataset's fabric is plain and light.
GARMENT = Garment(
    id="g1",
    category="other",
    color="λευκό",
    color_family="white",
    pattern="solid",
    fabric="cotton",
    formality=3,
    tactile_cue="",
    zone="center",
    condition=[],
    stain=Stain(level=StainLevel.LIKELY),
)


class Sample(NamedTuple):
    path: Path
    stained: bool
    boxes: list[Box]  # where the stains are; may be empty for a stained photo the dataset left unboxed


def yolo_boxes(label: Path) -> list[Box]:
    boxes = []
    for line in label.read_text(encoding="utf-8").splitlines() if label.exists() else []:
        parts = line.split()
        if len(parts) == 5:
            cx, cy, w, h = (float(v) for v in parts[1:])
            x, y = max(0.0, cx - w / 2), max(0.0, cy - h / 2)
            boxes.append(Box(x=x, y=y, w=min(w, 1 - x), h=min(h, 1 - y)))
    return boxes


def dataset_samples(folder: Path, per_class: int, seed: int = 0) -> list[Sample]:
    """At most `per_class` stained and as many clean photos, the same ones for the same seed."""
    rng = random.Random(seed)
    samples = []
    for name, stained in (("stain", True), ("defect_free", False)):
        paths = sorted((folder / "images" / name).glob("*.jpg"))
        for path in rng.sample(paths, min(per_class, len(paths))):
            samples.append(Sample(path, stained, yolo_boxes(folder / "annotations" / name / f"{path.stem}.txt")))
    return samples


def with_grid(path: Path, grid: int = STAIN_GRID) -> str:
    """The photo as the app sends a close-up: scaled down, the numbered grid drawn on it, JPEG base64."""
    image = Image.open(path).convert("RGB")
    image.thumbnail((LONG_EDGE, LONG_EDGE))
    width, height = image.size
    draw = ImageDraw.Draw(image)
    line = max(1, round(min(width, height) / 400))
    for color, line_width in (((0, 0, 0), line * 3), ((255, 255, 255), line)):
        for i in range(1, grid):
            draw.line([(i * width / grid, 0), (i * width / grid, height)], fill=color, width=line_width)
            draw.line([(0, i * height / grid), (width, i * height / grid)], fill=color, width=line_width)
    size = max(10, round(min(width, height) / (grid * 5)))
    font = ImageFont.load_default(size=size)
    for cell in range(1, grid * grid + 1):
        col, row = (cell - 1) % grid, (cell - 1) // grid
        xy = (col * width / grid + size / 3, row * height / grid + size / 3)
        draw.text(xy, str(cell), font=font, fill=(255, 255, 255), stroke_width=max(2, size // 5), stroke_fill=(0, 0, 0))
    out = io.BytesIO()
    image.save(out, "JPEG", quality=JPEG_QUALITY)
    return base64.b64encode(out.getvalue()).decode()


def locate(sample: Sample, api: str | None) -> StainSpot | None:
    """The spot the model points at on this close-up; None when the call failed."""
    request = StainRequest(image_b64=with_grid(sample.path), garment=GARMENT, lang="el")
    if len(request.image_b64) > MAX_CLOSEUP_B64_CHARS:
        return None
    try:
        if api:
            payload = request.model_dump(mode="json")
            response = httpx.post(f"{api}/api/stain", json=payload, timeout=common.API_TIMEOUT_S)
            response.raise_for_status()
            return StainSpot.model_validate(response.json())
        return stain.locate_stain(request)
    except (llm.AiError, httpx.HTTPError):
        return None


def tip_garment(spot: StainSpot) -> Garment:
    """The close-up's garment with the spot's kind and tip, for the tip rules."""
    return GARMENT.model_copy(
        update={"stain": Stain(level=StainLevel.LIKELY, kind=spot.kind), "cleaning_tip": spot.cleaning_tip}
    )


def score(samples: list[Sample], spots: list[StainSpot | None]) -> dict[str, float]:
    answered = [(s, spot) for s, spot in zip(samples, spots) if spot is not None]
    per_photo = [[(int(spot.cell is not None), s.stained)] for s, spot in answered]
    metrics = {"auroc": common.pooled_auroc(per_photo)}
    metrics["auroc_low"], metrics["auroc_high"] = common.interval(per_photo)
    stained = [(s, spot) for s, spot in answered if s.stained]
    clean = [spot for s, spot in answered if not s.stained]
    pointed = [(s, spot) for s, spot in stained if spot.cell is not None]
    metrics["recall"] = len(pointed) / len(stained) if stained else float("nan")
    metrics["specificity"] = sum(spot.cell is None for spot in clean) / len(clean) if clean else float("nan")
    targets = [(spot.cell, set().union(*(cells(box) for box in s.boxes))) for s, spot in pointed if s.boxes]
    metrics["hit"] = sum(cell in t for cell, t in targets) / len(targets) if targets else float("nan")
    metrics["near"] = sum(near(cell, t) for cell, t in targets) / len(targets) if targets else float("nan")
    metrics["answered"] = len(answered) / len(samples) if samples else 0.0
    tips = [spot for _, spot in answered if spot.cell is not None]
    unsafe = sum(bool(tip_problems(tip_garment(spot))) for spot in tips)
    metrics["unsafe_tips"] = unsafe / len(tips) if tips else float("nan")
    return metrics


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--dataset", type=Path, help="a Fabric Stain Dataset folder")
    parser.add_argument("--per-class", type=int, default=60, help="stained and clean photos each")
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--api", help="a deployed api, e.g. https://aweare-api.vercel.app, instead of this code")
    parser.add_argument("--save", type=Path, help="keep the model's answers in this JSON file")
    parser.add_argument("--answers", type=Path, help="score answers kept with --save again, no model calls")
    args = parser.parse_args()

    if args.answers:
        saved = json.loads(args.answers.read_text(encoding="utf-8"))
        samples = [Sample(Path(a["photo"]), a["stained"], [Box.model_validate(b) for b in a["boxes"]]) for a in saved]
        spots = [None if a["spot"] is None else StainSpot.model_validate(a["spot"]) for a in saved]
    else:
        if not args.dataset:
            raise SystemExit("Pass --dataset, or --answers with saved answers")
        samples = dataset_samples(args.dataset, args.per_class)
        print(f"{len(samples)} close-ups, one call each")  # noqa: T201  command-line report, not a log
        with ThreadPoolExecutor(args.workers) as pool:
            spots = list(pool.map(lambda s: locate(s, args.api), samples))
        if args.save:
            saved = [
                {
                    "photo": str(s.path),
                    "stained": s.stained,
                    "boxes": [b.model_dump() for b in s.boxes],
                    "spot": None if spot is None else spot.model_dump(mode="json"),
                }
                for s, spot in zip(samples, spots)
            ]
            args.save.write_text(json.dumps(saved, ensure_ascii=False, indent=1), encoding="utf-8")

    for name, value in score(samples, spots).items():
        print(f"{name:12} {value:.3f}")  # noqa: T201
    for sample, spot in zip(samples, spots):
        if spot is not None and spot.cell is not None and (problems := tip_problems(tip_garment(spot))):
            print(f"{sample.path.name}: {', '.join(problems)}: {spot.cleaning_tip}")  # noqa: T201


if __name__ == "__main__":
    main()
