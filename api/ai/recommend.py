"""POST /api/recommend without MOCK: the model proposes, the stylist rules decide."""

from ai import prompts
from ai.llm import AiError, complete
from ai.schemas import LlmProposal, require_language
from ai.stylist import enforce, formality_range, rules_outfit
from models import Recommendation, RecommendRequest

EFFORT = "low"  # a short choice over a short list; the user is waiting [PROVISIONAL]


def recommend_outfit(request: RecommendRequest) -> Recommendation:
    allowed = formality_range(request.occasion)
    garments = request.inventory.model_dump_json(include={"items"}, exclude_none=True)
    try:
        proposal = complete(
            system=prompts.load("recommend", request.lang, min_formality=allowed[0], max_formality=allowed[1]),
            prompt=f"Occasion: {request.occasion}\nGarments: {garments}",
            output=LlmProposal,
            effort=EFFORT,
            check=lambda result: require_language(request.lang, [result.rationale]),
        )
    except AiError:
        # Unlike analysis, a recommendation can always be made from rules alone.
        return rules_outfit(request.inventory, request.lang, allowed)
    result = enforce(request.inventory, proposal.outfit, proposal.rationale, request.lang, allowed)
    return result if result.outfit else rules_outfit(request.inventory, request.lang, allowed)
