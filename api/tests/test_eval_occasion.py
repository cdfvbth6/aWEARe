"""The occasion eval scores with the stylist's own rules: no network, no model."""

import math

from ai import eval_occasion as ev
from models import Garment


def garment(category: str, formality: int, wear: tuple = ()) -> Garment:
    return Garment(id="g1", category=category, color="μαύρο", color_family="black", pattern="solid",
                   fabric="cotton", formality=formality, wear=list(wear), tactile_cue="", zone="center", condition=[],
                   stain={"level": "none"})


def test_auroc_counts_ties_as_half():
    assert ev.auroc([3, 2], [1, 0]) == 1.0
    assert ev.auroc([1], [1]) == 0.5
    assert ev.auroc([0], [1]) == 0.0
    assert math.isnan(ev.auroc([], [1]))


def test_pyjamas_suit_home_and_score_lowest_for_coffee():
    pyjamas, blazer = garment("sleepwear", 1), garment("jacket", 4)
    assert ev.suitability(pyjamas, "σπίτι") == 0
    assert ev.suitability(pyjamas, "καφές") < ev.suitability(blazer, "καφές") <= -1
    assert ev.suitability(None, "σπίτι") < ev.suitability(pyjamas, "καφές")


def test_every_dataset_label_suits_known_occasions():
    assert all(set(occasions) <= set(ev.OCCASIONS) for occasions in ev.SUITS.values())


def test_score_reports_auroc_and_the_two_costly_mistakes():
    photos = [ev.Photo(ev.Path(f"{i}.jpg"), occasions) for i, occasions in
              enumerate([["σπίτι"], ["σπίτι"], ["καφές", "δουλειά"], ["δουλειά", "γάμος"]])]
    # The second pyjama was taken for a t-shirt to go out in: a leak.
    garments = [garment("sleepwear", 1), garment("tshirt", 2), garment("shirt", 3), None]
    metrics = ev.score(photos, garments)
    assert metrics["auroc_σπίτι"] == 1.0
    assert metrics["found"] == 0.75
    assert metrics["home_leak"] == 0.5
    assert metrics["kept_home"] == 0.0


def test_dataset_sample_keeps_listed_adult_labels_and_is_repeatable(tmp_path):
    (tmp_path / "images").mkdir()
    rows = ["image,sender_id,label,kids"]
    for i in range(5):
        for label, kids in (("Blazer", "False"), ("Hat", "False"), ("T-Shirt", "True")):
            name = f"{label}-{kids}-{i}"
            rows.append(f"{name},1,{label},{kids}")
            (tmp_path / "images" / f"{name}.jpg").write_bytes(b"\xff\xd8\xff")
    (tmp_path / "images.csv").write_text("\n".join(rows), encoding="utf-8")
    photos = ev.dataset_photos(tmp_path, per_label=3)
    assert len(photos) == 3
    assert all(p.occasions == ev.SUITS["Blazer"] for p in photos)
    assert photos == ev.dataset_photos(tmp_path, per_label=3)


def test_the_kind_of_occasion_counts_more_than_formality():
    hoodie = garment("tshirt", 1, ("home", "sport", "casual"))
    shirt = garment("shirt", 2, ("casual", "work"))
    assert ev.suitability(hoodie, "γυμναστήριο") > ev.suitability(shirt, "γυμναστήριο")
    assert ev.suitability(shirt, "δουλειά") > ev.suitability(hoodie, "δουλειά")
    assert ev.suitability(hoodie, "καφές") > -ev.KEPT_HOME  # formality 1, still wearable out


def test_saved_answers_score_the_same_again_and_name_the_mistakes(tmp_path):
    photos = [ev.Photo(ev.Path("hoodie.jpg"), ["σπίτι", "καφές", "γυμναστήριο"]), ev.Photo(ev.Path("x.jpg"), ["καφές"])]
    garments = [garment("tshirt", 1, ("home",)), None]
    ev.save_answers(tmp_path / "answers.json", "model", "abcd1234", photos, garments)
    model, prompt_hash, loaded_photos, loaded = ev.load_answers(tmp_path / "answers.json")
    assert (model, prompt_hash) == ("model", "abcd1234")
    assert (loaded_photos, loaded) == (photos, garments)
    lines = ev.mistakes(photos, garments)
    assert lines[0].startswith("hoodie.jpg: kept home; wear misses καφές, γυμναστήριο")
    assert lines[1] == "x.jpg: no garment found"


def test_photos_checked_by_hand_overrule_the_dataset_label(tmp_path):
    labels = tmp_path / "labels.json"
    labels.write_text('{"a.jpg": ["σπίτι"]}', encoding="utf-8")
    photos = [ev.Photo(ev.Path("x/a.jpg"), ["καφές", "δουλειά"]), ev.Photo(ev.Path("x/b.jpg"), ["καφές"])]
    assert [p.occasions for p in ev.checked(photos, labels)] == [["σπίτι"], ["καφές"]]


def test_the_checked_labels_use_known_occasions():
    import json

    labels = json.loads(ev.CHECKED.read_text(encoding="utf-8"))
    assert all(occasions and set(occasions) <= set(ev.OCCASIONS) for occasions in labels.values())


def test_auroc_by_ranks_matches_counting_every_pair():
    import random

    rng = random.Random(1)
    pos, neg = [rng.randint(-5, 0) for _ in range(40)], [rng.randint(-8, -2) for _ in range(50)]
    counted = sum((p > n) + 0.5 * (p == n) for p in pos for n in neg) / (len(pos) * len(neg))
    assert math.isclose(ev.auroc(pos, neg), counted)


def test_the_overall_auroc_pools_every_garment_and_occasion_with_an_interval():
    photos = [ev.Photo(ev.Path(f"{i}.jpg"), occasions) for i, occasions in
              enumerate([["σπίτι"], ["καφές", "δουλειά"], ["δουλειά", "γάμος"], ["σπίτι", "καφές", "γυμναστήριο"]])]
    garments = [garment("sleepwear", 1), garment("shirt", 3), garment("jacket", 4), garment("tshirt", 2)]
    metrics = ev.score(photos, garments)
    assert 0.5 < metrics["auroc_all"] <= 1.0
    assert metrics["auroc_all_low"] <= metrics["auroc_all"] <= metrics["auroc_all_high"]
