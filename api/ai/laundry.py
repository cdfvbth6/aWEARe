"""Hard laundry rules (golden rule: in code, not prompts). Pure functions: no network, no model.

The model advises per garment (ai/care.py); these rules correct what must never be wrong and build the loads:
a load holds one colour group, so whites never go in with darks.
"""

from models import CarePlan, Condition, Detergent, GarmentCare, Inventory, Iron, StainLevel, WashGroup, WashLoad

# Hottest wash per colour group and for delicates: colours fade and wool shrinks. [PROVISIONAL]
MAX_TEMPERATURE: dict[WashGroup, int] = {WashGroup.WHITE: 60, WashGroup.LIGHT: 40, WashGroup.COLOR: 40, WashGroup.DARK: 30}
MAX_DELICATE_TEMPERATURE = 30
TEMPERATURES = (20, 30, 40, 60)


def _cap(temperature: int, limit: int) -> int:
    return max(t for t in TEMPERATURES if t <= min(temperature, limit))


def correct(garment: GarmentCare, inventory: Inventory) -> GarmentCare:
    """The model's advice for one garment, with the rules applied."""
    item = next(g for g in inventory.items if g.id == garment.id)
    limit = MAX_TEMPERATURE[garment.wash_group]
    if garment.detergent == Detergent.DELICATE:
        limit = min(limit, MAX_DELICATE_TEMPERATURE)
    iron = garment.iron
    if Condition.WRINKLED in item.condition and iron == Iron.NONE:
        iron = Iron.LOW  # it was seen wrinkled: the lowest setting is the safe one
    stained = item.stain.level != StainLevel.NONE
    return garment.model_copy(update={
        "temperature_c": _cap(garment.temperature_c, limit),
        "iron": iron,
        # Never stain advice for a garment without a visible stain.
        "scrub_stain": garment.scrub_stain if stained else None,
        "stain_care": garment.stain_care if stained else None,
    })


def missing_ids(inventory: Inventory, advice: list[GarmentCare]) -> set[str]:
    return {g.id for g in inventory.items} - {g.id for g in advice}


def care_plan(inventory: Inventory, advice: list[GarmentCare]) -> CarePlan:
    """One corrected entry per garment in inventory order (unknown ids dropped), and the loads."""
    by_id = {g.id: g for g in advice}
    garments = [correct(by_id[item.id], inventory) for item in inventory.items if item.id in by_id]
    loads = []
    for group in WashGroup:
        members = [g for g in garments if g.machine_washable and g.wash_group == group]
        if members:
            temperature = min(g.temperature_c for g in members)
            loads.append(WashLoad(group=group, temperature_c=temperature, garment_ids=[g.id for g in members]))
    return CarePlan(garments=garments, loads=loads)
