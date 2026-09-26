"""Sends the test set of build.py through the api code, in process, exactly as the app's requests go: analysis, live
view, stain pointing, care labels, washing advice and the outfit. Costs about 116 model calls (README.md).

One JSON line per answer in <dir>/results.jsonl, written as soon as it arrives; a second run skips what is there,
so a cut run goes on where it stopped. From the repo root, with the api's Python and the key in the environment:
  PYTHONPATH=api api/.venv/Scripts/python ml/eval_scenes/run.py --dir ../eval/set
"""

import argparse
import base64
import json
import time
import traceback
from pathlib import Path

import ai.analyze
from ai import care, care_label, live, recommend, stain
from models import (
    AnalyzeRequest,
    CareLabelRequest,
    CareRequest,
    Garment,
    Inventory,
    LiveRequest,
    RecommendRequest,
    Stain,
    StainLevel,
    StainRequest,
)

# What the web says the garment is when it asks for a stain's cell: the first reading of the dataset's class.
CATEGORY_OF = {
    "dress": "dress", "hat": "hat", "longsleeve": "tshirt", "outwear": "jacket", "pants": "trousers",
    "shirt": "shirt", "shoes": "shoes", "shorts": "shorts", "skirt": "skirt", "t-shirt": "tshirt",
}
OCCASIONS = ["δουλειά", "καφές με φίλους", "γάμος", "βόλτα, κάτι άνετο", "βραδινή έξοδος", "γυμναστήριο"]


def b64(path: Path) -> str:
    return base64.b64encode(path.read_bytes()).decode()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--dir", type=Path, required=True, help="the test set build.py wrote")
    folder = parser.parse_args().dir
    results = folder / "results.jsonl"
    manifest = json.loads((folder / "manifest.json").read_text(encoding="utf-8"))

    def rows() -> list[dict]:
        return [json.loads(line) for line in results.read_text(encoding="utf-8").splitlines()] if results.exists() else []

    finished = {(r["task"], r["id"]) for r in rows()}

    def save(task: str, item: str, started: float, **answer) -> None:
        row = {"task": task, "id": item, "seconds": round(time.monotonic() - started, 2), **answer}
        with results.open("a", encoding="utf-8") as out:
            out.write(json.dumps(row, ensure_ascii=False) + "\n")
        print(task, item, row["seconds"], "error" if "error" in answer else "ok", flush=True)  # noqa: T201  progress

    def attempt(task: str, item: str, work) -> None:
        if (task, item) in finished:
            return
        started = time.monotonic()
        try:
            save(task, item, started, **work())
        except Exception as error:  # noqa: BLE001  a failure is a result too: it is scored as such
            save(task, item, started, error=f"{type(error).__name__}: {error}", trace=traceback.format_exc()[-400:])

    raw: list = []
    original = ai.analyze.complete

    def spy(**kwargs):  # keeps the model's own answer, raw stain scores included, before the rules
        answer = original(**kwargs)
        raw.append(answer)
        return answer

    ai.analyze.complete = spy

    for scene in manifest["scenes"]:
        def analyze_scene(scene=scene) -> dict:
            raw.clear()
            request = AnalyzeRequest(images_b64=[b64(folder / "scenes" / f"{scene['id']}.jpg")], lang="el")
            inventory = ai.analyze.analyze_frames(request)
            scores = [g.stain_score for g in raw[-1].garments] if raw else []
            return {"inventory": inventory.model_dump(mode="json"), "raw_scores": scores}

        attempt("analyze", scene["id"], analyze_scene)
        attempt("live", scene["id"], lambda scene=scene: {"view": live.look(
            LiveRequest(image_b64=b64(folder / "live" / f"{scene['id']}.jpg"), lang="el")).model_dump(mode="json")})

    for shot in manifest["closeups"]:
        garment = Garment(
            id="g1", category=CATEGORY_OF[shot["label"]], color="", color_family="multi", pattern="solid",
            fabric="other", formality=3, tactile_cue="", zone="center", condition=[],
            stain=Stain(level=StainLevel.LIKELY),
        )
        attempt("stain", shot["id"], lambda shot=shot, garment=garment: {"spot": stain.locate_stain(
            StainRequest(image_b64=b64(folder / "closeups" / f"{shot['id']}.jpg"), garment=garment, lang="el")
        ).model_dump(mode="json")})

    for label in manifest["labels"]:
        attempt("label", label["id"], lambda label=label: {"label": care_label.read_care_label(
            CareLabelRequest(images_b64=[b64(folder / "labels" / f"{label['id']}.jpg")], lang="el")
        ).model_dump(mode="json")})

    # Washing advice and outfits on the analysis' own inventories, as the app chains them.
    analyses = {r["id"]: r for r in rows() if r["task"] == "analyze" and "inventory" in r}
    usable = [sid for sid in sorted(analyses) if analyses[sid]["inventory"]["items"]]
    for sid, occasion in zip(usable[:6], OCCASIONS):
        inventory = Inventory.model_validate(analyses[sid]["inventory"])
        attempt("care", sid, lambda inventory=inventory: {"plan": care.plan_care(
            CareRequest(inventory=inventory, lang="el")).model_dump(mode="json")})
        attempt("recommend", sid, lambda inventory=inventory, occasion=occasion: {
            "occasion": occasion,
            "outfit": recommend.recommend_outfit(
                RecommendRequest(occasion=occasion, inventory=inventory, lang="el")).model_dump(mode="json"),
        })


if __name__ == "__main__":
    main()
