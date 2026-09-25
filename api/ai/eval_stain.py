"""How well /api/stain finds the stain's grid cell on our own close-ups. Costs real API calls.

Fixtures: the labelled close-ups in api/tests/fixtures/stains/ (format in ai/stain_dataset.py), made with the
web dataset page. Include clean close-ups too: they measure false alarms.

Run from api/:  python -m ai.eval_stain
Prints, over stained close-ups: hit (the answer is a cell the stain touches), near (at most one cell away, still
within reach of a searching fingertip) and missed (no cell answered); over clean ones: false alarms. Appends one
row to ai/eval_stain_runs.csv to compare models, prompts and effort.
"""

import base64
import csv
import hashlib
from datetime import UTC, datetime
from pathlib import Path

from ai import llm, stain
from ai.stain_dataset import FIXTURES, StainSample, cells, load
from models import STAIN_GRID, Garment, Stain, StainLevel, StainRequest

RUNS = Path(__file__).resolve().parent / "eval_stain_runs.csv"
PROMPT = Path(__file__).resolve().parent / "prompts" / "stain.md"


def near(cell: int, targets: set[int], grid: int = STAIN_GRID) -> bool:
    """Within one cell (also diagonally) of any target cell."""
    row, col = divmod(cell - 1, grid)
    return any(abs(row - (t - 1) // grid) <= 1 and abs(col - (t - 1) % grid) <= 1 for t in targets)


def request(sample: StainSample, folder: Path) -> StainRequest:
    image = base64.b64encode((folder / sample.grid_image).read_bytes()).decode()
    garment = Garment(
        id="g1", category=sample.category, color=sample.color, color_family="multi", pattern="other",
        fabric="other", formality=3, tactile_cue="", zone="center", condition=[], stain=Stain(level=StainLevel.LIKELY),
    )
    return StainRequest(image_b64=image, garment=garment, lang="el")


def score(samples: list[StainSample], folder: Path = FIXTURES) -> dict[str, float]:
    stained = hits = nears = missed = clean = false_alarms = 0
    for sample in samples:
        answer = stain.locate_stain(request(sample, folder)).cell
        targets = set().union(*(cells(box) for box in sample.stains))
        if not targets:
            clean += 1
            false_alarms += answer is not None
            continue
        stained += 1
        missed += answer is None
        hits += answer is not None and answer in targets
        nears += answer is not None and near(answer, targets)
    return {
        "hit": hits / stained if stained else 0.0,
        "near": nears / stained if stained else 0.0,
        "missed": missed / stained if stained else 0.0,
        "false_alarm": false_alarms / clean if clean else 0.0,
    }


def main() -> None:
    samples = load()
    if not samples:
        raise SystemExit(f"No labelled close-ups in {FIXTURES}: make some with web/src/camera/dev/stain.html")
    metrics = score(samples)
    for name, value in metrics.items():
        print(f"{name:12} {value:.2f}")  # noqa: T201  command-line report, not a log

    row = {
        "date": datetime.now(UTC).date().isoformat(),
        "model": llm.MODEL,
        "effort": stain.EFFORT,
        "prompt_hash": hashlib.sha256(PROMPT.read_bytes()).hexdigest()[:8],
        "close_ups": len(samples),
        "stained": sum(bool(s.stains) for s in samples),
        **{k: f"{v:.3f}" for k, v in metrics.items()},
    }
    new_file = not RUNS.exists()
    with RUNS.open("a", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(row))
        if new_file:
            writer.writeheader()
        writer.writerow(row)


if __name__ == "__main__":
    main()
