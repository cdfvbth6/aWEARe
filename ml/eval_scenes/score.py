"""Scores <dir>/results.jsonl against <dir>/manifest.json: how accurate every part of the app that depends on the
model is (README.md). Every rate comes with its 95% Wilson interval, since the samples are small. No model call:
writes <dir>/report.txt and <dir>/report.json. From the repo root, with the api's Python (it reuses the app's own
cell scoring):
  PYTHONPATH=api api/.venv/Scripts/python ml/eval_scenes/score.py --dir ml/eval_scenes/runs/2026-09-26
"""

import argparse
import json
import math
import re
import statistics
from collections import Counter, defaultdict
from pathlib import Path

from ai.eval_stain import near
from ai.stain_dataset import Box, cells

# What the model may call a garment of each dataset class (its labels are coarser than the app's 28 kinds).
ACCEPT = {
    "dress": {"dress"},
    "hat": {"hat"},
    "longsleeve": {"tshirt", "sweater", "hoodie"},
    "outwear": {"jacket", "coat", "blazer", "cardigan", "vest"},
    "pants": {"trousers", "jeans", "leggings", "sleepwear"},
    "shirt": {"shirt"},
    "shoes": {"shoes"},
    "shorts": {"shorts", "swimwear"},
    "skirt": {"skirt"},
    "t-shirt": {"tshirt"},
}
EXPECTED_ZONE = ["mid-left", "center", "mid-right"]
# Colour families a garment of a measured family may fairly be called (light and shade move colours).
NEAR_COLOUR = {
    "black": {"black", "navy", "grey"}, "white": {"white", "grey", "beige"},
    "grey": {"grey", "white", "black", "beige", "blue"}, "beige": {"beige", "white", "brown", "grey", "pink", "yellow"},
    "brown": {"brown", "beige", "black", "orange", "red"}, "navy": {"navy", "blue", "black"},
    "blue": {"blue", "navy", "grey", "green"}, "green": {"green", "blue", "grey"},
    "red": {"red", "pink", "orange", "purple", "brown"}, "pink": {"pink", "red", "purple", "beige"},
    "purple": {"purple", "pink", "blue", "red"}, "yellow": {"yellow", "orange", "beige", "green"},
    "orange": {"orange", "red", "yellow", "brown", "pink"},
}
WASH_GROUP = {
    "white": {"white"}, "black": {"dark"}, "navy": {"dark"}, "brown": {"dark"}, "grey": {"dark", "light"},
    "beige": {"light", "white"}, "blue": {"color", "dark", "light"}, "pink": {"color", "light"},
    "yellow": {"color", "light"}, "multi": {"color", "dark", "light"},
}
LATIN = re.compile(r"[A-Za-z]")


def wilson(k: int, n: int, z: float = 1.96) -> tuple[float, float]:
    if n == 0:
        return float("nan"), float("nan")
    p = k / n
    centre = (p + z * z / (2 * n)) / (1 + z * z / n)
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / (1 + z * z / n)
    return max(0.0, centre - half), min(1.0, centre + half)


def rate(k: int, n: int) -> str:
    if n == 0:
        return "n/a"
    low, high = wilson(k, n)
    return f"{k}/{n} = {100 * k / n:.0f}% [{100 * low:.0f}-{100 * high:.0f}]"


def auroc(positives: list[float], negatives: list[float]) -> float:
    if not positives or not negatives:
        return float("nan")
    wins = sum((p > q) + 0.5 * (p == q) for p in positives for q in negatives)
    return wins / (len(positives) * len(negatives))


def column(zone: str) -> int:
    return 0 if "left" in zone else 2 if "right" in zone else 1


def match(garments: list[dict]) -> tuple[list[dict | None], int]:
    """Each slot's garment: the first the model placed in that column of the frame; and how many it added."""
    by_column = defaultdict(list)
    for garment in garments:
        by_column[column(garment["zone"])].append(garment)
    added = sum(max(0, len(v) - 1) for v in by_column.values())
    return [by_column[i][0] if by_column[i] else None for i in range(3)], added


def latency(rows: list[dict]) -> str:
    seconds = sorted(r["seconds"] for r in rows)
    if not seconds:
        return "n/a"
    return f"median {statistics.median(seconds):.1f} s, slowest {seconds[-1]:.1f} s"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--dir", type=Path, required=True, help="a test set with its results.jsonl")
    folder = parser.parse_args().dir
    manifest = json.loads((folder / "manifest.json").read_text(encoding="utf-8"))
    rows = [json.loads(line) for line in (folder / "results.jsonl").read_text(encoding="utf-8").splitlines()]
    by = defaultdict(dict)
    for row in rows:
        by[row["task"]][row["id"]] = row
    report: dict[str, dict] = {}
    lines: list[str] = []

    def say(text: str = "") -> None:
        lines.append(text)

    # 1. Garments in the analysis.
    scenes = manifest["scenes"]
    answered = [s for s in scenes if "inventory" in by["analyze"].get(s["id"], {})]
    exact_count = found = extras = right_kind = zone_right = colour_exact = colour_near = colour_n = 0
    per_class, wrong, colour_misses = Counter(), [], []
    stain_hits, stain_levels, stain_pos, stain_neg, stain_fa, stain_fa_n = [], [], [], [], 0, 0
    hole_hits, hole_as_stain, damage_fa, damage_fa_n = [], 0, 0, 0
    for scene in answered:
        row = by["analyze"][scene["id"]]
        items, raw = row["inventory"]["items"], row["raw_scores"]
        exact_count += len(items) == 3
        slots, added = match(items)
        extras += added
        for index, (slot, garment) in enumerate(zip(scene["slots"], slots)):
            flaw = slot["flaw"]
            if garment is None:
                if flaw and flaw["kind"] == "stain":
                    stain_hits.append((flaw, False))
                if flaw and flaw["kind"] == "hole":
                    hole_hits.append((flaw, False))
                continue
            found += 1
            ok = garment["category"] in ACCEPT[slot["label"]]
            right_kind += ok
            per_class[(slot["label"], ok)] += 1
            if not ok:
                wrong.append(f"{slot['photo']} ({slot['label']}) called {garment['category']}")
            zone_right += garment["zone"] == EXPECTED_ZONE[index]
            if slot["plain"]:
                colour_n += 1
                colour_exact += garment["color_family"] == slot["pixel_family"]
                close = garment["color_family"] in NEAR_COLOUR.get(slot["pixel_family"], {slot["pixel_family"]})
                colour_near += close
                if not close:
                    colour_misses.append(f"{scene['id']} {slot['photo']}: pixels {slot['pixel_family']}, "
                                         f"model {garment['color_family']} ({garment['color']})")
            score = raw[items.index(garment)] if items.index(garment) < len(raw) else 0.0
            level = garment["stain"]["level"]
            if flaw and flaw["kind"] == "stain":
                stain_hits.append((flaw, level != "none"))
                stain_levels.append(level)
                stain_pos.append(score)
            elif flaw and flaw["kind"] == "hole":
                hole_hits.append((flaw, bool(garment.get("damage"))))
                hole_as_stain += level != "none"
            else:
                stain_neg.append(score)
                stain_fa_n += 1
                stain_fa += level != "none"
            if not (flaw and flaw["kind"] == "hole"):
                damage_fa_n += 1
                damage_fa += bool(garment.get("damage"))
    total_slots = 3 * len(answered)
    say("GARMENTS (analysis, one frame per scene, 3 garments each)")
    say(f"  scenes answered        {rate(len(answered), len(scenes))}")
    say(f"  exact count of 3       {rate(exact_count, len(answered))}")
    say(f"  garments found         {rate(found, total_slots)}; extra garments reported: {extras}")
    say(f"  kind right             {rate(right_kind, found)}")
    for label in sorted({s['label'] for sc in scenes for s in sc['slots']}):
        say(f"    {label:11} {rate(per_class[(label, True)], per_class[(label, True)] + per_class[(label, False)])}")
    say(f"  zone exactly right     {rate(zone_right, found)}")
    say(f"  colour family (plain garments, measured from pixels): exact {rate(colour_exact, colour_n)}, "
        f"close {rate(colour_near, colour_n)}")
    say(f"  time                   {latency(list(by['analyze'].values()))}")
    for text in wrong:
        say(f"    wrong kind: {text}")
    for text in colour_misses:
        say(f"    colour apart: {text}")
    report["garments"] = {"found": [found, total_slots], "kind": [right_kind, found], "exact_count": [exact_count, len(answered)],
                          "zone": [zone_right, found], "colour_near": [colour_near, colour_n], "extras": extras}

    # 2. Stains and holes in the analysis.
    say()
    say("STAINS (analysis: a stain counts as seen at 'possible' or 'likely')")
    seen = sum(hit for _, hit in stain_hits)
    say(f"  painted stains seen    {rate(seen, len(stain_hits))}")
    for key in ("size", "type"):
        for value in sorted({f[key] for f, _ in stain_hits}):
            group = [hit for f, hit in stain_hits if f[key] == value]
            say(f"    {key} {value:8} {rate(sum(group), len(group))}")
    for low, high in ((35, 45), (45, 60), (60, 256)):
        group = [hit for f, hit in stain_hits if low <= f["contrast"] < high]
        say(f"    contrast {low}-{high if high < 256 else 'up':4} {rate(sum(group), len(group))}")
    say(f"  said as 'likely'       {Counter(stain_levels)['likely']} of {len(stain_levels)} seen on a found garment")
    say(f"  false alarms           {rate(stain_fa, stain_fa_n)} of garments with nothing painted")
    say(f"  AUROC of the raw score {auroc(stain_pos, stain_neg):.2f} (painted {len(stain_pos)}, clean {len(stain_neg)})")
    say("HOLES (analysis: damage reported)")
    holes_seen = sum(hit for _, hit in hole_hits)
    say(f"  painted holes seen     {rate(holes_seen, len(hole_hits))}; reported as a stain instead: {hole_as_stain}")
    say(f"  false alarms           {rate(damage_fa, damage_fa_n)} of garments with no hole")
    report["stains"] = {"seen": [seen, len(stain_hits)], "false_alarms": [stain_fa, stain_fa_n],
                        "auroc": auroc(stain_pos, stain_neg)}
    report["holes"] = {"seen": [holes_seen, len(hole_hits)], "false_alarms": [damage_fa, damage_fa_n]}

    # 3. The live view while filming.
    say()
    say("LIVE VIEW (640 px frame, the fast model)")
    live_rows = [by["live"][s["id"]] for s in scenes if "view" in by["live"].get(s["id"], {})]
    live_exact = live_found = committed = live_right = abstained = 0
    for scene in scenes:
        row = by["live"].get(scene["id"], {})
        if "view" not in row:
            continue
        garments = row["view"]["garments"]
        live_exact += len(garments) == 3
        slots, _ = match(garments)
        for slot, garment in zip(scene["slots"], slots):
            if garment is None:
                continue
            live_found += 1
            if garment["category"] == "other":
                abstained += 1
            else:
                committed += 1
                live_right += garment["category"] in ACCEPT[slot["label"]]
    say(f"  frames answered        {rate(len(live_rows), len(scenes))}")
    say(f"  exact count of 3       {rate(live_exact, len(live_rows))}")
    say(f"  garments found         {rate(live_found, 3 * len(live_rows))}")
    say(f"  kind right when named  {rate(live_right, committed)}; said by colour only ('other'): {abstained}")
    say(f"  time                   {latency(live_rows)}")
    report["live"] = {"answered": [len(live_rows), len(scenes)], "kind": [live_right, committed], "found": [live_found, 3 * len(live_rows)]}

    # 4. Stain pointing on close-ups.
    say()
    say("STAIN POINTING (close-up with the 5 by 5 grid)")
    pointed = hit = near_hit = clean_alarm = clean_n = stained_n = 0
    for shot in manifest["closeups"]:
        row = by["stain"].get(shot["id"], {})
        if "spot" not in row:
            continue
        cell = row["spot"]["cell"]
        if shot["stained"]:
            stained_n += 1
            if cell is not None:
                pointed += 1
                targets = cells(Box(**shot["box"]))
                hit += cell in targets
                near_hit += near(cell, targets)
        else:
            clean_n += 1
            clean_alarm += cell is not None
    say(f"  stain pointed at       {rate(pointed, stained_n)}")
    say(f"  right cell             {rate(hit, pointed)}; within one cell {rate(near_hit, pointed)}")
    say(f"  clean close-up, a cell given anyway {rate(clean_alarm, clean_n)}")
    say(f"  time                   {latency(list(by['stain'].values()))}")
    report["pointing"] = {"pointed": [pointed, stained_n], "hit": [hit, pointed], "near": [near_hit, pointed],
                          "false_alarms": [clean_alarm, clean_n]}

    # 5. Care labels printed in words.
    say()
    say("CARE LABELS (printed in words)")
    true_pos = false_pos = false_neg = exact_sets = temp_right = readable = 0
    labels = [label for label in manifest["labels"] if "label" in by["label"].get(label["id"], {})]
    for label in labels:
        row = by["label"].get(label["id"], {})
        if "label" not in row:
            continue
        answer = row["label"]
        readable += answer["readable"]
        got, want = set(answer["symbols"]), set(label["symbols"])
        true_pos += len(got & want)
        false_pos += len(got - want)
        false_neg += len(want - got)
        exact_sets += got == want
        temp_right += answer["wash_temp_c"] == label["temp"]
        if got != want:
            say(f"    {label['id']}: missed {sorted(want - got)}, added {sorted(got - want)}")
    say(f"  readable               {rate(readable, len(labels))}")
    say(f"  symbols right          precision {rate(true_pos, true_pos + false_pos)}, recall {rate(true_pos, true_pos + false_neg)}")
    say(f"  whole label right      {rate(exact_sets, len(labels))}; temperature right {rate(temp_right, len(labels))}")
    report["labels"] = {"precision": [true_pos, true_pos + false_pos], "recall": [true_pos, true_pos + false_neg],
                        "exact": [exact_sets, len(labels)], "temperature": [temp_right, len(labels)]}

    # 6. Washing advice and outfits on the analysis' own inventories.
    say()
    say("WASHING ADVICE (wash group against the garment's colour)")
    group_ok = group_n = 0
    for sid, row in by["care"].items():
        if "plan" not in row:
            continue
        items = {g["id"]: g for g in by["analyze"][sid]["inventory"]["items"]}
        for advice in row["plan"]["garments"]:
            family = items[advice["id"]]["color_family"] if advice["id"] in items else None
            if family:
                group_n += 1
                group_ok += advice["wash_group"] in WASH_GROUP.get(family, {"color"})
    say(f"  wash group fits colour {rate(group_ok, group_n)}")
    say("OUTFIT RULES on real answers")
    checks = Counter()
    for sid, row in by["recommend"].items():
        if "outfit" not in row:
            checks["failed call"] += 1
            continue
        inventory = {g["id"]: g for g in by["analyze"][sid]["inventory"]["items"]}
        outfit = row["outfit"]["outfit"]
        chosen = [inventory[i] for i in outfit if i in inventory]
        checks["runs"] += 1
        checks["unknown id"] += len(outfit) - len(chosen)
        checks["two of one kind"] += len(chosen) - len({g["category"] for g in chosen})
        checks["underwear"] += sum(g["category"] == "underwear" for g in chosen)
        checks["stained with a clean one of its kind left out"] += sum(
            g["stain"]["level"] != "none" and any(
                o["category"] == g["category"] and o["stain"]["level"] == "none" and o["id"] not in outfit
                for o in inventory.values())
            for g in chosen)
        checks["latin letters in the rationale"] += bool(LATIN.search(row["outfit"]["rationale"]))
        checks["empty outfit"] += not chosen
    for name, value in checks.items():
        say(f"  {name:48} {value}")
    report["care"] = {"wash_group": [group_ok, group_n]}
    report["outfit_rules"] = dict(checks)

    (folder / "report.json").write_text(json.dumps(report, indent=1, ensure_ascii=False), encoding="utf-8")
    (folder / "report.txt").write_text("\n".join(lines), encoding="utf-8")
    print("\n".join(lines))  # noqa: T201  command-line report, not a log


if __name__ == "__main__":
    main()
