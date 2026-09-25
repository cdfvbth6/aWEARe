"""API contract v0.8: the single source of truth for request and response shapes.

Change it only in its own PR, and in that PR regenerate web/src/api/schema.ts (npm run gen:api)
and update api/fixtures/.
"""

from enum import StrEnum
from typing import Annotated, Literal

from pydantic import BaseModel, BeforeValidator, Field, ValidationInfo, field_validator

Lang = Literal["el", "en"]

# Frames of one short video of the same surface, sent together to /api/analyze.
MAX_FRAMES = 4
# All frames together. A 1280 px JPEG at quality 0.85 is under 400 kB, and base64 adds a third.
# Vercel refuses request bodies over 4.5 MB before they reach the api, so stay under that.
MAX_IMAGES_B64_CHARS = 4_000_000
# One small frame of the live video (/api/live), sent every few seconds while the user films.
MAX_LIVE_IMAGE_B64_CHARS = 400_000
# One close-up of a garment (/api/stain), sharp enough to show a faint stain.
MAX_CLOSEUP_B64_CHARS = 1_500_000
# The close-up carries a numbered STAIN_GRID by STAIN_GRID grid, cells 1.. row by row from the top left, drawn by
# the web (STAIN_GRID in web/src/camera/config.ts, an api test checks they match). Cells are codes, not coordinates.
STAIN_GRID = 5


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


class ColorFamily(StrEnum):
    """The colour's family, for matching an outfit in code. `color` keeps the everyday name that is spoken."""

    BLACK = "black"
    WHITE = "white"
    GREY = "grey"
    BEIGE = "beige"
    BROWN = "brown"
    NAVY = "navy"
    BLUE = "blue"
    GREEN = "green"
    RED = "red"
    PINK = "pink"
    PURPLE = "purple"
    YELLOW = "yellow"
    ORANGE = "orange"
    MULTI = "multi"


class Fabric(StrEnum):
    """What the garment is probably made of, which is also how it looks and feels: its texture."""

    COTTON = "cotton"
    DENIM = "denim"
    KNIT = "knit"
    WOOL = "wool"
    LINEN = "linen"
    SILK = "silk"
    LEATHER = "leather"
    SYNTHETIC = "synthetic"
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


class Condition(StrEnum):
    """What else the model sees on a garment besides stains. Told when the user picks the garment up."""

    WRINKLED = "wrinkled"
    INSIDE_OUT = "inside_out"


def _known(allowed: type[StrEnum]) -> BeforeValidator:
    def drop_unknown(value: object) -> object:
        # An unexpected code from the model must not fail the whole answer.
        if isinstance(value, list):
            return [code for code in value if code in {*allowed}]
        return value

    return BeforeValidator(drop_unknown)


FrameIssues = Annotated[list[FrameIssue], _known(FrameIssue)]
Conditions = Annotated[list[Condition], _known(Condition)]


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


class StainSide(StrEnum):
    """The side that was up in the first capture, or the other one, seen after the garments were turned over."""

    FRONT = "front"
    BACK = "back"


class Stain(BaseModel):
    level: StainLevel
    side: StainSide | None = Field(default=None, description="only for a stain; back only if the back was seen")
    location: str | None = None
    kind: str | None = None


# What an unexpected label becomes. An unknown colour counts as a strong one: the safe side when matching.
UNKNOWN_LABEL: dict[str, tuple[type[StrEnum], str]] = {
    "category": (Category, Category.OTHER),
    "pattern": (Pattern, Pattern.OTHER),
    "color_family": (ColorFamily, ColorFamily.MULTI),
    "fabric": (Fabric, Fabric.OTHER),
}


class GarmentBase(BaseModel):
    """Garment fields shared by the api and the vision model's output (api/ai/schemas.py)."""

    category: Category
    color: str = Field(description='in the request lang, e.g. "σκούρο μπλε"')
    color_family: ColorFamily
    pattern: Pattern
    fabric: Fabric = Field(description="also the texture: knit, denim, leather, shiny silk or satin")
    formality: Literal[1, 2, 3, 4, 5] = Field(description="1 home/gym … 5 formal")
    tactile_cue: str = Field(description='what the hand can feel, e.g. "κουμπάκια στον γιακά"')
    zone: Zone
    condition: Conditions = Field(description="only what is clearly visible; empty when unsure")
    cleaning_tip: str | None = None

    @field_validator("category", "pattern", "color_family", "fabric", mode="before")
    @classmethod
    def unknown_is_other(cls, value: object, info: ValidationInfo) -> object:
        # An unexpected label from the model must not fail the whole analysis.
        allowed, fallback = UNKNOWN_LABEL[info.field_name]
        return value if value in {*allowed} else fallback


class DetectedGarment(GarmentBase):
    """A garment before the backend numbers it. Any `id` the model sends is ignored."""

    stain: Stain


class Garment(DetectedGarment):
    id: str = Field(description='"g1", "g2"… assigned by the backend in reading order')


class Inventory(BaseModel):
    items: list[Garment]
    frame_issues: FrameIssues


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
    images_b64: list[str] = Field(
        min_length=1,
        max_length=MAX_FRAMES,
        description="the front: JPEG frames of the same view, a moment apart; zones refer to the first one",
    )
    back_images_b64: list[str] = Field(
        default_factory=list,
        max_length=MAX_FRAMES,
        description="the same garments turned over where they lay; empty when the back was skipped",
    )
    lang: Lang = "el"

    @field_validator("images_b64", "back_images_b64")
    @classmethod
    def frames_fit(cls, frames: list[str], info: ValidationInfo) -> list[str]:
        # Both sides together stay under the limit: the front is validated first, so it is in info.data.
        earlier = info.data.get("images_b64", []) if info.field_name == "back_images_b64" else []
        if any(not frame for frame in frames) or sum(map(len, [*earlier, *frames])) > MAX_IMAGES_B64_CHARS:
            raise ValueError("frames empty or too large")
        return frames


class LiveRequest(BaseModel):
    image_b64: str = Field(
        min_length=1,
        max_length=MAX_LIVE_IMAGE_B64_CHARS,
        description="one small JPEG frame of the live video, base64 without a data: prefix",
    )


class LiveView(BaseModel):
    """What a fast model sees in one frame while the user films: framing only, no garment details."""

    garment_count: int = Field(ge=0, le=30)
    frame_issues: FrameIssues


class StainRequest(BaseModel):
    image_b64: str = Field(
        min_length=1,
        max_length=MAX_CLOSEUP_B64_CHARS,
        description="one close-up JPEG with the numbered grid drawn on it, base64 without a data: prefix",
    )
    garment: Garment = Field(description="the stained garment from the inventory, to say what to look for")
    lang: Lang = "el"


class StainSpot(BaseModel):
    """Where the stain is on the close-up's grid. No cell when none is visible: never a guess."""

    cell: int | None = Field(ge=1, le=STAIN_GRID * STAIN_GRID, description="grid cell, row by row from the top left")
    kind: str | None = Field(description='in the request lang, e.g. "καφές"; none when unsure')
    cleaning_tip: str | None = Field(description="one short sentence for this kind of stain, at this spot")


class WashGroup(StrEnum):
    """Laundry colour group: a load never mixes groups, so whites never go in with darks. Spoken in this order."""

    WHITE = "white"
    LIGHT = "light"
    COLOR = "color"
    DARK = "dark"


class Detergent(StrEnum):
    WHITE = "white"
    COLOR = "color"
    DARK = "dark"
    DELICATE = "delicate"
    REGULAR = "regular"


class Iron(StrEnum):
    NONE = "none"
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"


WashTemperature = Literal[20, 30, 40, 60]


class GarmentCare(BaseModel):
    """How to wash one garment. The laundry rules in api/ai/laundry.py have the last word on these values."""

    id: str
    machine_washable: bool
    wash_group: WashGroup
    temperature_c: WashTemperature
    detergent: Detergent
    iron: Iron
    scrub_stain: bool | None = Field(description="only for a stained garment: whether the stain may be rubbed")
    stain_care: str | None = Field(description="only for a stained garment: one sentence in the request lang")


class WashLoad(BaseModel):
    """One machine load, built by code: one colour group, at the gentlest temperature of its garments."""

    group: WashGroup
    temperature_c: WashTemperature
    garment_ids: list[str]


class CarePlan(BaseModel):
    garments: list[GarmentCare] = Field(description="every garment of the inventory, in its order")
    loads: list[WashLoad]


class CareRequest(BaseModel):
    inventory: Inventory
    lang: Lang = "el"


class RecommendRequest(BaseModel):
    occasion: str = Field(min_length=1, max_length=200)
    inventory: Inventory
    lang: Lang = "el"


class Health(BaseModel):
    status: Literal["ok"] = "ok"
    mock: bool
