"""Runs the real analyze pipeline on our own photos and scores it. Costs real API calls.

Fixtures: api/tests/fixtures/*.jpg plus api/tests/fixtures/labels.json, e.g.
  {"flatlay-01.jpg": [{"category": "shirt", "stained": true}, {"category": "shirt", "stained": false}]}

Run from api/:  python -m ai.eval --long-edge 1280 --quality 0.85
Prints count accuracy, category accuracy, stain precision and stain recall (a missed stain is worse than a
false one), and appends one row to ai/eval_runs.csv to compare models, prompts and image settings.
"""

import argparse
import base64
import csv
import hashlib
import json
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path

from ai import llm
from ai.analyze import analyze_frames
from models import AnalyzeRequest, StainLevel

FIXTURES = Path(__file__).resolve().parent.parent / "tests" / "fixtures"
RUNS = Path(__file__).resolve().parent / "eval_runs.csv"
PROMPTS = Path(__file__).resolve().parent / "prompts"


def score(labels: dict[str, list[dict]]) -> dict[str, float]:
    count_ok = category_hits = category_total = 0
    tp = fp = fn = 0
    for photo, expected in labels.items():
        image = base64.b64encode((FIXTURES / photo).read_bytes()).decode()
        found = analyze_frames(AnalyzeRequest(images_b64=[image], lang="el")).items
        count_ok += len(found) == len(expected)
        want = Counter(e["category"] for e in expected)
        got = Counter(g.category.value for g in found)
        category_hits += sum((want & got).values())
        category_total += len(expected)
        # Stains per category, without ids to match on: pair stained with flagged first (the kindest pairing).
        for category in want:
            truth = sorted((e["stained"] for e in expected if e["category"] == category), reverse=True)
            seen = sorted((g.stain.level != StainLevel.NONE for g in found if g.category.value == category), reverse=True)
            for stained, flagged in zip(truth, seen):
                tp += stained and flagged
                fp += flagged and not stained
                fn += stained and not flagged
            fn += sum(truth[len(seen) :])  # stained garments the model missed entirely
    return {
        "count_accuracy": count_ok / len(labels),
        "category_accuracy": category_hits / category_total,
        "stain_precision": tp / (tp + fp) if tp + fp else 1.0,
        "stain_recall": tp / (tp + fn) if tp + fn else 1.0,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--long-edge", type=int, required=True, help="camera setting the photos were taken with")
    parser.add_argument("--quality", type=float, required=True)
    args = parser.parse_args()

    labels = json.loads((FIXTURES / "labels.json").read_text(encoding="utf-8"))
    metrics = score(labels)
    for name, value in metrics.items():
        print(f"{name:18} {value:.2f}")  # noqa: T201  command-line report, not a log

    prompt_hash = hashlib.sha256(b"".join(p.read_bytes() for p in sorted(PROMPTS.glob("*.md")))).hexdigest()[:8]
    row = {"date": datetime.now(UTC).date().isoformat(), "model": llm.MODEL, "prompt_hash": prompt_hash,
           "long_edge": args.long_edge, "quality": args.quality, "photos": len(labels),
           **{k: f"{v:.3f}" for k, v in metrics.items()}}
    new_file = not RUNS.exists()
    with RUNS.open("a", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(row))
        if new_file:
            writer.writeheader()
        writer.writerow(row)


if __name__ == "__main__":
    main()
