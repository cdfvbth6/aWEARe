"""The stain eval's scoring and tip rules: no network, no model."""

from pathlib import Path

from ai import eval_stain_level as ev
from models import Garment


def garment(level: str = "likely", tip: str | None = "Κρύο νερό από την ανάποδη.", kind: str | None = "καφές",
            fabric: str = "cotton", family: str = "blue") -> Garment:
    return Garment(id="g1", category="shirt", color="γαλάζιο", color_family=family, pattern="solid", fabric=fabric,
                   formality=3, tactile_cue="", zone="center", condition=[], cleaning_tip=tip,
                   stain={"level": level, "kind": kind} if level != "none" else {"level": "none"})


def test_a_safe_short_tip_has_no_problem():
    assert ev.tip_problems(garment()) == []
    assert ev.tip_problems(garment(level="none", tip=None)) == []  # no stain, no tip needed


def test_the_safety_rules():
    assert ev.tip_problems(garment(tip=None)) == ["no tip"]
    assert "chlorine on wool or silk" in ev.tip_problems(garment(tip="Λίγη χλωρίνη.", fabric="wool"))
    assert "chlorine on a coloured garment" in ev.tip_problems(garment(tip="Λίγη χλωρίνη."))
    assert ev.tip_problems(garment(tip="Πλύνε το χωρίς χλωρίνη.")) == []
    assert "chlorine mixed with ammonia or vinegar" in ev.tip_problems(
        garment(tip="Χλωρίνη με ξίδι.", family="white")
    )
    assert "hot water on a protein stain" in ev.tip_problems(garment(tip="Ζεστό νερό αμέσως.", kind="αίμα"))
    assert "promises the stain will go" in ev.tip_problems(garment(tip="Θα φύγει σίγουρα."))
    assert "too long" in ev.tip_problems(garment(tip="Ένα. Δύο. Τρία."))


def test_score_ranks_by_the_most_stained_garment():
    samples = [ev.Sample(Path("a.jpg"), True), ev.Sample(Path("b.jpg"), True), ev.Sample(Path("c.jpg"), False)]
    answers = [[garment("none", None), garment("likely")], [garment("possible")], [garment("none", None)]]
    metrics = ev.score(samples, answers)
    assert metrics["auroc"] == 1.0
    assert metrics["recall_possible"] == 1.0 and metrics["recall_likely"] == 0.5
    assert metrics["precision_possible"] == 1.0
    assert metrics["found"] == 1.0
    assert metrics["unsafe_tips"] == 0.0


def test_nothing_found_scores_as_no_stain():
    samples = [ev.Sample(Path("a.jpg"), True), ev.Sample(Path("b.jpg"), False)]
    metrics = ev.score(samples, [None, [garment("none", None)]])
    assert metrics["auroc"] == 0.5 and metrics["found"] == 0.5
