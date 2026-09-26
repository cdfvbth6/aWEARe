"""How well the app tells which garment suits which occasion: AUROC per occasion. Costs real API calls.

One garment per photo, from two sources:
- our own photos in api/tests/fixtures/occasion/ with labels.json, the occasions each one suits, e.g.
  {"pyjama-1.jpg": ["σπίτι"], "blazer-1.jpg": ["δουλειά", "γάμος"]};
- optionally a public dataset in the layout of the Clothing dataset (github.com/alexeygrigorev/clothing-dataset,
  CC0): images.csv (image, sender_id, label, kids) and images/<image>.jpg. Its labels become occasions
  through SUITS, or through eval_occasion_labels.json for the photos checked by hand. Keep it outside the repo.

Run from api/:  python -m ai.eval_occasion --dataset ../../datasets/clothing-dataset --per-label 20
With --api https://aweare-api.vercel.app the photos go to a deployed api instead, with its prompt, model and
key: what the users get. The scoring stays local.
Each photo goes through the real analyze call; its garment gets a score per occasion from the stylist's own
rules (formality distance, clothes for home kept home). Prints AUROC per occasion and their mean, the overall
AUROC over every garment and occasion together (auroc_all) with its 95% bootstrap interval, how often a
garment was found, and the two mistakes that matter most: clothes for home that would go out (home_leak) and
clothes for going out kept home (kept_home), then the photos behind them. Appends one row to
ai/eval_occasion_runs.csv.

--save FILE keeps what the model answered for each photo (garment descriptions only, keep the file outside the
repo); --answers FILE scores those answers again without a single call, for a change in the stylist's rules.
A new prompt or model needs a new run.
"""

import argparse
import base64
import csv
import hashlib
import json
import math
import random
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from pathlib import Path
from typing import NamedTuple

import httpx

from ai import llm, stylist
from ai.analyze import analyze_frames
from models import AnalyzeRequest, Garment, Inventory

API_TIMEOUT_S = 60

FIXTURES = Path(__file__).resolve().parent.parent / "tests" / "fixtures" / "occasion"
RUNS = Path(__file__).resolve().parent / "eval_occasion_runs.csv"
# Dataset photos checked one by one (file name → occasions), overruling SUITS: its labels are often wrong (denim
# jackets as "Blazer", pyjama shorts as "Shorts"). [PROVISIONAL] checked by Claude, a model close to the one
# measured, so it may share its blind spots: a teammate should review it.
CHECKED = Path(__file__).resolve().parent / "eval_occasion_labels.json"
PROMPTS = Path(__file__).resolve().parent / "prompts"

# The occasions scored, as the user would say them: each goes through stylist.read_occasion.
OCCASIONS = ["σπίτι", "καφές", "γυμναστήριο", "δουλειά", "γάμος"]
HOME, OUT = "σπίτι", "καφές"
# Clothing dataset label → the occasions it suits. Labels not listed (shoes, hats, "Not sure") are skipped.
# [PROVISIONAL] coarse: a label covers many garments ("Pants" is jeans, trousers and joggers alike), and some
# photos are mislabelled (a denim shirt as "Blazer"). The dataset has no sleepwear: its "Undershirt" is a
# sleeveless top worn out too, so `home_leak` comes from our own photos only.
SUITS: dict[str, list[str]] = {
    "T-Shirt": ["σπίτι", "καφές", "γυμναστήριο"],
    "Longsleeve": ["σπίτι", "καφές"],
    "Hoodie": ["σπίτι", "καφές", "γυμναστήριο"],
    "Shorts": ["σπίτι", "καφές", "γυμναστήριο"],
    "Undershirt": ["σπίτι", "καφές", "γυμναστήριο"],
    "Top": ["καφές"],
    "Pants": ["καφές", "δουλειά"],
    "Skirt": ["καφές", "δουλειά"],
    "Dress": ["καφές", "δουλειά"],
    "Polo": ["καφές", "δουλειά"],
    "Blouse": ["καφές", "δουλειά"],
    "Outwear": ["καφές", "δουλειά"],
    "Shirt": ["καφές", "δουλειά", "γάμος"],
    "Blazer": ["δουλειά", "γάμος"],
}
# A garment kept home for an occasion out scores this much lower than any mismatch.
KEPT_HOME = 10
# The overall AUROC's interval: the photos drawn again with replacement this many times.
BOOTSTRAP_ROUNDS = 1000


class Photo(NamedTuple):
    path: Path
    occasions: list[str]


def own_photos(folder: Path = FIXTURES) -> list[Photo]:
    labels_file = folder / "labels.json"
    if not labels_file.exists():
        return []
    labels = json.loads(labels_file.read_text(encoding="utf-8"))
    return [Photo(folder / name, occasions) for name, occasions in labels.items()]


def dataset_photos(folder: Path, per_label: int, seed: int = 0) -> list[Photo]:
    """At most `per_label` photos of each label in SUITS, adults' clothes only, the same ones for the same seed."""
    by_label: dict[str, list[Path]] = {}
    with (folder / "images.csv").open(encoding="utf-8") as f:
        for row in csv.DictReader(f):
            if row["label"] in SUITS and row["kids"] == "False":
                by_label.setdefault(row["label"], []).append(folder / "images" / f"{row['image']}.jpg")
    rng = random.Random(seed)
    photos = []
    for label, paths in sorted(by_label.items()):
        available = sorted(p for p in paths if p.exists())
        photos += [Photo(p, SUITS[label]) for p in rng.sample(available, min(per_label, len(available)))]
    return photos


def checked(photos: list[Photo], labels: Path = CHECKED) -> list[Photo]:
    """The photos with the occasions checked by hand, where there are any."""
    by_name = json.loads(labels.read_text(encoding="utf-8")) if labels.exists() else {}
    return [Photo(p.path, by_name.get(p.path.name, p.occasions)) for p in photos]


def suitability(garment: Garment | None, occasion: str) -> int:
    """Higher is better: minus the stylist's own mismatch, and much lower when the garment is kept home."""
    if garment is None:
        return -2 * KEPT_HOME  # nothing found: the lowest score for every occasion
    read = stylist.read_occasion(occasion)
    kept_home = not stylist.wearable(Inventory(items=[garment], frame_issues=[]), read).items
    return -stylist.mismatch(garment, read) - KEPT_HOME * kept_home


def auroc(positives: list[float], negatives: list[float]) -> float:
    """The chance that a garment that suits scores above one that does not, ties counting half. By ranks
    (Mann-Whitney), fast enough for the bootstrap."""
    if not positives or not negatives:
        return float("nan")
    ranked = sorted([(s, True) for s in positives] + [(s, False) for s in negatives], key=lambda pair: pair[0])
    rank_sum, i = 0.0, 0
    while i < len(ranked):
        j = i
        while j < len(ranked) and ranked[j][0] == ranked[i][0]:
            j += 1
        rank_sum += (i + j + 1) / 2 * sum(suits for _, suits in ranked[i:j])  # tied scores share their mean rank
        i = j
    n_pos, n_neg = len(positives), len(negatives)
    return (rank_sum - n_pos * (n_pos + 1) / 2) / (n_pos * n_neg)


def pairs(photos: list[Photo], garments: list[Garment | None]) -> list[list[tuple[int, bool]]]:
    """Per photo, every occasion's (suitability, whether the garment suits it)."""
    return [[(suitability(g, o), o in p.occasions) for o in OCCASIONS] for p, g in zip(photos, garments)]


def pooled_auroc(per_photo: list[list[tuple[int, bool]]]) -> float:
    """One AUROC for any garment and any occasion: every pair that suits against every pair that does not."""
    flat = [pair for photo in per_photo for pair in photo]
    return auroc([s for s, suits in flat if suits], [s for s, suits in flat if not suits])


def interval(per_photo: list[list[tuple[int, bool]]], rounds: int = BOOTSTRAP_ROUNDS, seed: int = 0):
    """95% bootstrap interval of the overall AUROC: how much it moves with another sample of as many photos."""
    rng = random.Random(seed)
    values = sorted(
        value
        for value in (pooled_auroc(rng.choices(per_photo, k=len(per_photo))) for _ in range(rounds))
        if not math.isnan(value)
    )
    if not values:
        return float("nan"), float("nan")
    return values[int(0.025 * len(values))], values[min(len(values) - 1, int(0.975 * len(values)))]


def inventory_of(path: Path, api: str | None = None) -> list[Garment] | None:
    """The garments in one photo, from this code or a deployed `api`; None when the call failed. Shared with the
    stain eval (eval_stain_level.py)."""
    image = base64.b64encode(path.read_bytes()).decode()
    try:
        if api:
            response = httpx.post(
                f"{api}/api/analyze", json={"images_b64": [image], "lang": "el"}, timeout=API_TIMEOUT_S
            )
            response.raise_for_status()
            return Inventory.model_validate(response.json()).items
        return analyze_frames(AnalyzeRequest(images_b64=[image], lang="el")).items
    except (llm.AiError, httpx.HTTPError):
        return None


def analyze(photo: Photo, api: str | None = None) -> Garment | None:
    """The garment in the photo; None when none was found or the call failed (both lower `found`)."""
    items = inventory_of(photo.path, api)
    return items[0] if items else None


def score(photos: list[Photo], garments: list[Garment | None]) -> dict[str, float]:
    metrics = {}
    for occasion in OCCASIONS:
        pos = [suitability(g, occasion) for p, g in zip(photos, garments) if occasion in p.occasions]
        neg = [suitability(g, occasion) for p, g in zip(photos, garments) if occasion not in p.occasions]
        metrics[f"auroc_{occasion}"] = auroc(pos, neg)
    scored = [v for v in metrics.values() if not math.isnan(v)]  # NaN: no positives or no negatives
    metrics["auroc_mean"] = sum(scored) / len(scored) if scored else float("nan")
    per_photo = pairs(photos, garments)
    metrics["auroc_all"] = pooled_auroc(per_photo)
    metrics["auroc_all_low"], metrics["auroc_all_high"] = interval(per_photo)
    found = [g for g in garments if g is not None]
    metrics["found"] = len(found) / len(garments) if garments else 0.0
    home = [g for p, g in zip(photos, garments) if g is not None and p.occasions == [HOME]]
    out = [g for p, g in zip(photos, garments) if g is not None and OUT in p.occasions]
    metrics["home_leak"] = sum(suitability(g, OUT) > -KEPT_HOME for g in home) / len(home) if home else float("nan")
    metrics["kept_home"] = sum(suitability(g, OUT) <= -KEPT_HOME for g in out) / len(out) if out else float("nan")
    return metrics


def save_answers(path: Path, model: str, prompt_hash: str, photos: list[Photo], garments: list[Garment | None]):
    answers = [
        {"photo": str(p.path), "occasions": p.occasions, "garment": g.model_dump(mode="json") if g else None}
        for p, g in zip(photos, garments)
    ]
    data = {"model": model, "prompt_hash": prompt_hash, "answers": answers}
    path.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")


def load_answers(path: Path) -> tuple[str, str, list[Photo], list[Garment | None]]:
    data = json.loads(path.read_text(encoding="utf-8"))
    photos = [Photo(Path(a["photo"]), a["occasions"]) for a in data["answers"]]
    garments = [Garment.model_validate(a["garment"]) if a["garment"] else None for a in data["answers"]]
    return data["model"], data["prompt_hash"], photos, garments


def mistakes(photos: list[Photo], garments: list[Garment | None]) -> list[str]:
    """One line per photo that cost points: nothing found, kept home or out wrongly, or a `wear` without a kind
    of occasion the photo suits (the kind the AUROC misses)."""
    lines = []
    for photo, garment in zip(photos, garments):
        if garment is None:
            lines.append(f"{photo.path.name}: no garment found")
            continue
        problems = []
        if OUT in photo.occasions and suitability(garment, OUT) <= -KEPT_HOME:
            problems.append("kept home")
        if photo.occasions == [HOME] and suitability(garment, OUT) > -KEPT_HOME:
            problems.append("would go out")
        missed = [o for o in photo.occasions if garment.wear and stylist.read_occasion(o).wear not in garment.wear]
        if missed:
            problems.append(f"wear misses {', '.join(missed)}")
        if problems:
            wear = ",".join(garment.wear) or "?"
            lines.append(
                f"{photo.path.name}: {'; '.join(problems)} (suits {', '.join(photo.occasions)}; "
                f"model: {garment.category}, formality {garment.formality}, wear {wear})"
            )
    return lines


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--dataset", type=Path, help="a Clothing dataset folder (images.csv, images/)")
    parser.add_argument("--per-label", type=int, default=20, help="photos per dataset label")
    parser.add_argument("--workers", type=int, default=4, help="model calls at the same time")
    parser.add_argument("--api", help="a deployed api, e.g. https://aweare-api.vercel.app, instead of this code")
    parser.add_argument("--save", type=Path, help="keep the model's answers in this JSON file")
    parser.add_argument("--answers", type=Path, help="score answers kept with --save again, no model calls")
    args = parser.parse_args()

    if args.answers:
        model, prompt_hash, photos, garments = load_answers(args.answers)
        model = f"{model} (saved)"
    else:
        photos = own_photos() + (dataset_photos(args.dataset, args.per_label) if args.dataset else [])
        if not photos:
            raise SystemExit(f"No photos: add labels.json in {FIXTURES}, or pass --dataset")
        model = args.api or llm.MODEL
        prompt_hash = hashlib.sha256(b"".join(p.read_bytes() for p in sorted(PROMPTS.glob("*.md")))).hexdigest()[:8]
        print(f"{len(photos)} photos, one call each to {model}")  # noqa: T201  command-line report, not a log
        with ThreadPoolExecutor(args.workers) as pool:
            garments = list(pool.map(lambda photo: analyze(photo, args.api), photos))
        if args.save:
            save_answers(args.save, model, prompt_hash, photos, garments)
    photos = checked(photos)
    labels = json.loads(CHECKED.read_text(encoding="utf-8")) if CHECKED.exists() else {}
    print(f"{sum(p.path.name in labels for p in photos)} of {len(photos)} photos checked by hand")  # noqa: T201
    metrics = score(photos, garments)
    for name, value in metrics.items():
        print(f"{name:20} {value:.3f}")  # noqa: T201
    for line in mistakes(photos, garments):
        print(line)  # noqa: T201

    row = {
        "date": datetime.now(UTC).date().isoformat(),
        "model": model,
        "prompt_hash": prompt_hash,
        "photos": len(photos),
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
