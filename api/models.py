"""API contract v0.25: the single source of truth for request and response shapes.

Change it only in its own PR, and in that PR regenerate web/src/api/schema.ts (npm run gen:api)
and update api/tests/samples/.
"""

from enum import StrEnum
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, BeforeValidator, Field, ValidationInfo, computed_field, field_validator

Lang = Literal["el", "en"]

# Frames of one short video of the same surface, sent together to /api/analyze.
MAX_FRAMES = 4
# All frames together. A 1280 px JPEG at quality 0.85 is under 400 kB, and base64 adds a third.
# Vercel refuses request bodies over 4.5 MB before they reach the api, so stay under that.
MAX_IMAGES_B64_CHARS = 4_000_000
# One small frame of the live video (/api/live), sent every few seconds while the user films.
MAX_LIVE_IMAGE_B64_CHARS = 400_000
# Live frames sent again with the analysis: where garments came into view that the shot may miss.
MAX_SCAN_FRAMES = 2
# Garments remembered in a session while the user films, numbered as they heard them.
MAX_SEEN = 30
# Stains our on-device detector marked on the analysis frames, most confident first.
MAX_STAIN_MARKS = 12
# One spoken utterance (/api/speak): the app's sentences are short, a list line at most.
MAX_SPEAK_CHARS = 500
# One close-up of a garment (/api/stain), sharp enough to show a faint stain.
MAX_CLOSEUP_B64_CHARS = 1_500_000
# The close-up carries a numbered STAIN_GRID by STAIN_GRID grid, cells 1.. row by row from the top left, drawn by
# the web (STAIN_GRID in web/src/camera/config.ts, an api test checks they match). Cells are codes, not coordinates.
STAIN_GRID = 5


class Category(StrEnum):
    """What the garment is. The analyze prompt says what each one covers, the stylist rules (ai/stylist.py) where it
    goes in an outfit, and web/src/i18n/ how it is said."""

    SHIRT = "shirt"
    TSHIRT = "tshirt"
    SWEATER = "sweater"
    HOODIE = "hoodie"
    CARDIGAN = "cardigan"
    JACKET = "jacket"
    BLAZER = "blazer"
    COAT = "coat"
    VEST = "vest"
    TROUSERS = "trousers"
    JEANS = "jeans"
    SHORTS = "shorts"
    LEGGINGS = "leggings"
    TIGHTS = "tights"
    SKIRT = "skirt"
    DRESS = "dress"
    JUMPSUIT = "jumpsuit"
    SHOES = "shoes"
    SOCKS = "socks"  # never shoes: they were heard as "παπούτσια" when there was no socks category
    SLEEPWEAR = "sleepwear"  # pyjamas, nightgown, bathrobe, loungewear: never outside
    UNDERWEAR = "underwear"  # briefs, boxers, bras, vests worn under clothes
    SWIMWEAR = "swimwear"
    TIE = "tie"
    BELT = "belt"
    SCARF = "scarf"
    HAT = "hat"
    GLOVES = "gloves"
    BAG = "bag"
    OTHER = "other"  # said by its `name`, when the model gave one


# A garment of kind "other" is said by a name of a word or two ("γυαλιά ηλίου"); anything longer is not kept.
MAX_NAME_CHARS = 40


def _only_for_other(value: str | None, info: ValidationInfo) -> str | None:
    """Every other kind is said by its category, so a name is kept only for "other" and only when short."""
    name = (value or "").strip()
    return name if info.data.get("category") == Category.OTHER and 0 < len(name) <= MAX_NAME_CHARS else None


OtherName = Annotated[str | None, AfterValidator(_only_for_other)]


class Wear(StrEnum):
    """A kind of occasion a garment is meant for; most garments suit several."""

    HOME = "home"  # at home, in bed, lounging
    SPORT = "sport"
    CASUAL = "casual"  # coffee, a walk, shopping, school
    WORK = "work"
    EVENING = "evening"  # dinner, a date, a party, the theatre
    FORMAL = "formal"  # a wedding, a ceremony, an interview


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
    name: OtherName = Field(default=None, description='only for "other": what it is, e.g. "γυαλιά ηλίου"')
    color: str = Field(description='in the request lang, e.g. "σκούρο μπλε"')
    color_family: ColorFamily
    pattern: Pattern
    fabric: Fabric = Field(description="also the texture: knit, denim, leather, shiny silk or satin")
    formality: Literal[1, 2, 3, 4, 5] = Field(description="how dressy: 1 pyjamas, sportswear … 5 formal")
    wear: list[Wear] = Field(default=[], description="every kind of occasion it suits; empty when unknown")
    tactile_cue: str = Field(description='what the hand can feel, e.g. "κουμπάκια στον γιακά"')
    zone: Zone = Field(description="where the top of the garment lies (collar, waistband, hanger) in the first frame")
    from_left: int | None = Field(
        default=None, ge=1, description="its place from the left among the garments of its photo, 1 the leftmost"
    )
    condition: Conditions = Field(description="only what is clearly visible; empty when unsure")
    damage: str | None = Field(
        default=None,
        description='a hole, tear or broken part clearly seen, what and where in the request lang, e.g. "τρύπα στη '
        'φτέρνα"; null when none is visible. Such a garment is never proposed when another can take its place',
    )
    cleaning_tip: str | None = None

    @field_validator("category", "pattern", "color_family", "fabric", mode="before")
    @classmethod
    def unknown_is_other(cls, value: object, info: ValidationInfo) -> object:
        # An unexpected label from the model must not fail the whole analysis.
        allowed, fallback = UNKNOWN_LABEL[info.field_name]
        return value if value in {*allowed} else fallback

    @field_validator("wear", mode="before")
    @classmethod
    def unknown_wear_is_dropped(cls, value: object) -> object:
        return [w for w in value if w in {*Wear}] if isinstance(value, list) else value


class DetectedGarment(GarmentBase):
    """A garment before the backend numbers it. Any `id` the model sends is ignored."""

    stain: Stain


class Garment(DetectedGarment):
    id: str = Field(description='"g1", "g2"… assigned by the backend in reading order')


class Inventory(BaseModel):
    items: list[Garment]
    frame_issues: FrameIssues


ZONE_ORDER = list(Zone)


def assign_ids(detected: list[DetectedGarment], seen_as: list[int | None] | None = None) -> list[Garment]:
    """Number garments g1..gn: first the ones named to the user while filming, by their number (`seen_as`, so
    "ρούχο τρία" stays the third), then the rest in reading order (zone row by row, then category), so the same
    photo always gets the same ids and /api/recommend can refer to them."""
    numbers = seen_as or [None] * len(detected)

    def key(pair: tuple[DetectedGarment, int | None]) -> tuple:
        garment, number = pair
        return (0, number) if number else (1, ZONE_ORDER.index(garment.zone), garment.category.value)

    ordered = [garment for garment, _ in sorted(zip(detected, numbers, strict=True), key=key)]
    return [Garment(id=f"g{n}", **g.model_dump(exclude={"id"})) for n, g in enumerate(ordered, start=1)]


class Weather(BaseModel):
    """The rest of today where the user will be, from Open-Meteo. Whole degrees Celsius."""

    place: str = Field(
        description='the place the forecast is for, named in the request lang, e.g. "Θεσσαλονίκη"; empty for the'
        " weather nearby, when the user named no place or one that was not found"
    )
    now_c: int
    min_c: int
    max_c: int
    evening_c: int = Field(description="around 19:00 to 22:00, or now if the evening has passed")
    rain_prob: int = Field(ge=0, le=100, description="highest chance of rain for the rest of the day, in %")


class GapKind(StrEnum):
    """What the user's own clothes could not cover today. Found by the stylist rules, never by the model."""

    MORE_FORMAL = "more_formal"  # nothing formal enough for the occasion
    MORE_CASUAL = "more_casual"  # nothing relaxed enough, e.g. for the gym
    WARM_LAYER = "warm_layer"  # a cool evening and nothing free to wear on top
    RAIN = "rain"  # likely rain
    UNSTAINED = "unstained"  # the only item of a category has a stain


class Gap(BaseModel):
    kind: GapKind
    category: Category | None = Field(default=None, description="the garment category it is about, when it is one")


class Recommendation(BaseModel):
    outfit: list[str] = Field(description="garment ids from the inventory")
    rationale: str
    warnings: list[str]
    weather: Weather | None = Field(
        default=None, description="today's weather where the user said, or nearby; null when the forecast failed"
    )
    gaps: list[Gap] = Field(
        default=[], description="what the user's clothes could not cover today, also said as a warning"
    )


class FramesRequest(BaseModel):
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


class StainMark(BaseModel):
    """A stain our own detector (MediaPipe, on the phone) marked on the first frame of a side. A hint for the model,
    which decides: the detector is often wrong, and misses faint stains."""

    side: StainSide
    zone: Zone = Field(description="where the mark is, on the first frame of that side")
    score: float = Field(ge=0, le=1, description="how sure the detector is")


class SeenGarment(BaseModel):
    """A garment named to the user while they filmed, by the number they heard ("ρούχο τρία"). Session memory, kept
    by the web only: it goes back with every live frame and with the analysis, so the numbers never change."""

    number: int = Field(ge=1, le=MAX_SEEN)
    category: Category
    name: OtherName = Field(default=None, description='only for "other": what it is, e.g. "γυαλιά ηλίου"')
    color: str = Field(max_length=60, description='in the request lang, e.g. "σκούρο μπλε"')


class AnalyzeRequest(FramesRequest):
    """Frames of the clothes; zones refer to the first frame. With `seen`, the garments named while filming keep
    their numbers: they come first in the inventory, in that order."""

    scan_images_b64: list[str] = Field(
        default_factory=list,
        max_length=MAX_SCAN_FRAMES,
        description="small live frames where garments came into view, for the ones the shot may miss",
    )
    seen: list[SeenGarment] = Field(default_factory=list, max_length=MAX_SEEN)
    stain_marks: list[StainMark] = Field(default_factory=list, max_length=MAX_STAIN_MARKS)

    @field_validator("scan_images_b64")
    @classmethod
    def scan_fits(cls, frames: list[str], info: ValidationInfo) -> list[str]:
        # Each as small as a live frame, and all the frames of the request under one limit.
        earlier = [*info.data.get("images_b64", []), *info.data.get("back_images_b64", [])]
        too_big = any(not frame or len(frame) > MAX_LIVE_IMAGE_B64_CHARS for frame in frames)
        if too_big or sum(map(len, [*earlier, *frames])) > MAX_IMAGES_B64_CHARS:
            raise ValueError("scan frames empty or too large")
        return frames


class CareLabelRequest(FramesRequest):
    """Close-up frames of one garment's care label."""


class CareSymbol(StrEnum):
    """ISO 3758 care symbols, as codes: web/src/i18n/ says them. The temperature is a separate field."""

    MACHINE_WASH = "machine_wash"
    HAND_WASH = "hand_wash"
    DO_NOT_WASH = "do_not_wash"
    BLEACH_OK = "bleach_ok"
    NO_BLEACH = "no_bleach"
    TUMBLE_DRY_LOW = "tumble_dry_low"
    TUMBLE_DRY_NORMAL = "tumble_dry_normal"
    DO_NOT_TUMBLE_DRY = "do_not_tumble_dry"
    LINE_DRY = "line_dry"
    DRY_FLAT = "dry_flat"
    IRON_LOW = "iron_low"
    IRON_MEDIUM = "iron_medium"
    IRON_HIGH = "iron_high"
    DO_NOT_IRON = "do_not_iron"
    DRY_CLEAN = "dry_clean"
    DO_NOT_DRY_CLEAN = "do_not_dry_clean"


# Wash temperatures printed on care labels, in °C.
WASH_TEMPERATURES = (20, 30, 40, 50, 60, 70, 95)


class CareLabel(BaseModel):
    readable: bool = Field(description="false when no care label could be read in the frames")
    wash_temp_c: int | None = Field(default=None, description="maximum wash temperature printed on the label")
    symbols: list[CareSymbol]

    @field_validator("symbols", mode="before")
    @classmethod
    def drop_unknown_symbols(cls, value: object) -> object:
        if isinstance(value, list):
            return [symbol for symbol in value if symbol in {*CareSymbol}]
        return value

    @field_validator("wash_temp_c", mode="before")
    @classmethod
    def printed_temperatures_only(cls, value: object) -> object:
        # A misread number is worse than none: the user would wash at it.
        return value if value in WASH_TEMPERATURES else None


class LiveRequest(BaseModel):
    image_b64: str = Field(
        min_length=1,
        max_length=MAX_LIVE_IMAGE_B64_CHARS,
        description="one small JPEG frame of the live video, base64 without a data: prefix",
    )
    seen: list[SeenGarment] = Field(default_factory=list, max_length=MAX_SEEN)
    lang: Lang = "el"


class LiveGarment(BaseModel):
    """One garment in a live frame: what it is, in a few words, where it lies in this frame, and which one named
    before it is. The zone lets the hand guidance find a garment again after the phone moved."""

    category: Category
    name: OtherName = Field(default=None, description='only for "other": what it is, e.g. "γυαλιά ηλίου"')
    color: str = Field(description='in the request lang, e.g. "σκούρο μπλε"')
    zone: Zone = Field(description="where most of it lies in this frame")
    seen_as: int | None = Field(default=None, description="the number of the garment named before; null when new")


class LiveView(BaseModel):
    """What a fast model sees in one frame while the user films: the framing, and each garment matched to the ones
    named before. No stains, no details: those come with the analysis."""

    garments: list[LiveGarment] = Field(max_length=MAX_SEEN)
    frame_issues: FrameIssues

    @computed_field
    @property
    def garment_count(self) -> int:
        return len(self.garments)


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
    place: str | None = Field(
        default=None, max_length=100, description="where the user will be today, as they said it, for the weather"
    )


class AiStatus(StrEnum):
    """Whether the model provider answers, for `/api/health?ai=1`. Codes only: never the provider's message."""

    OK = "ok"
    NO_KEY = "no_key"  # the provider's key is not set in the backend env
    MALFORMED_KEY = "malformed_key"  # set, but not shaped like a key: quotes, "NAME=", spaces or hidden characters
    INVALID_KEY = "invalid_key"  # 401: wrong, revoked or mistyped
    NO_CREDITS = "no_credits"  # the account has no credit balance left
    NO_ACCESS = "no_access"  # 403: the key may not use this model
    MODEL_NOT_FOUND = "model_not_found"  # 404: a wrong model name
    BUSY = "busy"  # 429 or 5xx: rate limit, quota or overload; try again later
    BAD_REQUEST = "bad_request"  # any other 400
    UNREACHABLE = "unreachable"  # no answer at all


class SpeakRequest(BaseModel):
    """One utterance, spoken with Gemini's voice. Like every text of the user's, never logged."""

    text: str = Field(min_length=1, max_length=MAX_SPEAK_CHARS)
    lang: Lang = "el"


class Health(BaseModel):
    status: Literal["ok"] = "ok"
    commit: str | None = Field(default=None, description="the deployed git commit, short; None when run locally")
    ai: AiStatus | None = Field(default=None, description="only with ?ai=1: one tiny model call, cached for a minute")
    key: str | None = Field(
        default=None,
        description="only with ?ai=1: the key the backend has, masked: its last 4 characters, as AI Studio lists "
        'keys, and its length, e.g. "...RQAA, 39 characters"',
    )
