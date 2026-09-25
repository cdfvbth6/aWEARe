"""API contract v0.1: the single source of truth for request and response shapes.

Change it only in its own PR, and in that PR regenerate web/src/api/schema.ts (npm run gen:api)
and update contracts/fixtures/.
"""

from enum import StrEnum
from typing import Literal

from pydantic import BaseModel, Field, ValidationInfo, field_validator

Lang = Literal["el", "en"]

# A 1600 px JPEG at quality 0.8 is well under 1 MB; base64 adds a third.
MAX_IMAGE_B64_CHARS = 8_000_000


class Category(StrEnum):
    SHIRT = "shirt"
    TSHIRT = "tshirt"
    TROUSERS = "trousers"
    JEANS = "jeans"
    JACKET = "jacket"
    DRESS = "dress"
    SKIRT = "skirt"
    SHOES = "shoes"
    OTHER = "other"


class Pattern(StrEnum):
    SOLID = "solid"
    STRIPED = "striped"
    CHECKED = "checked"
    PRINTED = "printed"
    OTHER = "other"


class Zone(StrEnum):
    """Where the garment lies on the surface, read row by row. No coordinates: vision models are bad at them."""

    TOP_LEFT = "top-left"
    TOP_CENTER = "top-center"
    TOP_RIGHT = "top-right"
    MID_LEFT = "mid-left"
    CENTER = "center"
    MID_RIGHT = "mid-right"
    BOTTOM_LEFT = "bottom-left"
    BOTTOM_CENTER = "bottom-center"
    BOTTOM_RIGHT = "bottom-right"


class StainLevel(StrEnum):
    """The confidence threshold behind these levels lives only in api/ai/."""

    NONE = "none"
    POSSIBLE = "possible"
    LIKELY = "likely"


class FrameIssue(StrEnum):
    CUT_OFF_LEFT = "cut_off_left"
    CUT_OFF_RIGHT = "cut_off_right"
    CUT_OFF_TOP = "cut_off_top"
    CUT_OFF_BOTTOM = "cut_off_bottom"
    TOO_DARK = "too_dark"
    OVERLAPPING = "overlapping"
    BLURRY = "blurry"


class ErrorCode(StrEnum):
    BAD_REQUEST = "bad_request"
    BAD_IMAGE = "bad_image"
    IMAGE_TOO_DARK = "image_too_dark"
    LLM_FAILED = "llm_failed"
    LLM_INVALID_JSON = "llm_invalid_json"
    TIMEOUT = "timeout"
    UPSTREAM_UNAVAILABLE = "upstream_unavailable"
    INTERNAL = "internal"


RETRYABLE = {
    ErrorCode.LLM_FAILED,
    ErrorCode.LLM_INVALID_JSON,
    ErrorCode.TIMEOUT,
    ErrorCode.UPSTREAM_UNAVAILABLE,
    ErrorCode.INTERNAL,
}


class ApiError(BaseModel):
    """Every failure response has this shape, with a non 2xx status."""

    code: ErrorCode
    retryable: bool


class Stain(BaseModel):
    level: StainLevel
    location: str | None = None
    kind: str | None = None


class GarmentBase(BaseModel):
    """Garment fields shared by the api and the vision model's output (api/ai/schemas.py)."""

    category: Category
    color: str = Field(description='in the request lang, e.g. "σκούρο μπλε"')
    pattern: Pattern
    formality: Literal[1, 2, 3, 4, 5] = Field(description="1 home/gym … 5 formal")
    tactile_cue: str = Field(description='what the hand can feel, e.g. "κουμπάκια στον γιακά"')
    zone: Zone
    cleaning_tip: str | None = None

    @field_validator("category", "pattern", mode="before")
    @classmethod
    def unknown_is_other(cls, value: object, info: ValidationInfo) -> object:
        # An unexpected label from the model must not fail the whole analysis.
        allowed = Category if info.field_name == "category" else Pattern
        return value if value in {*allowed} else "other"


class DetectedGarment(GarmentBase):
    """A garment before the backend numbers it. Any `id` the model sends is ignored."""

    stain: Stain


class Garment(DetectedGarment):
    id: str = Field(description='"g1", "g2"… assigned by the backend in reading order')


class Inventory(BaseModel):
    items: list[Garment]
    frame_issues: list[FrameIssue]

    @field_validator("frame_issues", mode="before")
    @classmethod
    def drop_unknown_issues(cls, value: object) -> object:
        if isinstance(value, list):
            return [issue for issue in value if issue in {*FrameIssue}]
        return value


ZONE_ORDER = list(Zone)


def assign_ids(detected: list[DetectedGarment]) -> list[Garment]:
    """Number garments g1..gn in reading order (zone row by row, then category), so the same photo
    always gets the same ids and /api/recommend can refer to them."""
    ordered = sorted(detected, key=lambda g: (ZONE_ORDER.index(g.zone), g.category.value))
    return [Garment(id=f"g{n}", **g.model_dump(exclude={"id"})) for n, g in enumerate(ordered, start=1)]


class Recommendation(BaseModel):
    outfit: list[str] = Field(description="garment ids from the inventory")
    rationale: str
    warnings: list[str]


class AnalyzeRequest(BaseModel):
    image_b64: str = Field(min_length=1, max_length=MAX_IMAGE_B64_CHARS)
    lang: Lang = "el"


class RecommendRequest(BaseModel):
    occasion: str = Field(min_length=1, max_length=200)
    inventory: Inventory
    lang: Lang = "el"


class Health(BaseModel):
    status: Literal["ok"] = "ok"
    mock: bool
