"""POST /api/care without MOCK: the model advises per garment, the laundry rules correct it and build the loads."""

from ai import prompts
from ai.laundry import care_plan, missing_ids
from ai.llm import InvalidOutput, complete
from ai.schemas import LlmCare, require_language
from models import CarePlan, CareRequest

# Text only, a short answer per garment; the user has just got dressed and is waiting. [PROVISIONAL]
EFFORT = "low"


def plan_care(request: CareRequest) -> CarePlan:
    inventory = request.inventory
    garments = inventory.model_dump_json(include={"items"}, exclude_none=True)

    def check(answer: LlmCare) -> None:
        if missing_ids(inventory, answer.garments):
            raise InvalidOutput  # every garment gets advice, or the walk through the clothes has gaps
        require_language(request.lang, [g.stain_care for g in answer.garments])

    answer = complete(
        system=prompts.load("care", request.lang),
        prompt=f"Garments: {garments}",
        output=LlmCare,
        effort=EFFORT,
        check=check,
    )
    return care_plan(inventory, answer.garments)
