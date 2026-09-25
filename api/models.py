"""API contract v0: the single source of truth for request and response shapes.

Change it only in its own PR, and in that PR regenerate web/src/api/schema.ts (npm run gen:api)
and update contracts/fixtures/.
"""

from typing import Annotated, Literal

from pydantic import BaseModel, Field, model_validator

Lang = Literal["el", "en"]
Category = Literal["shirt", "tshirt", "trousers", "jeans", "jacket", "dress", "skirt", "shoes", "other"]
Pattern = Literal["solid", "striped", "checked", "printed", "other"]
Unit = Annotated[float, Field(ge=0, le=1)]

# A 1600 px JPEG at quality 0.8 is well under 1 MB; base64 adds a third.
MAX_IMAGE_B64_CHARS = 8_000_000


class Position(BaseModel):
    label: str = Field(description='"top-left", "center"… or free text in the request lang')
    bbox: tuple[Unit, Unit, Unit, Unit] = Field(description="x1, y1, x2, y2 normalized 0 to 1")


class Stain(BaseModel):
    present: bool
    confidence: Unit
    location: str | None = None
    kind: str | None = None


class Condition(BaseModel):
    wrinkled: bool | None = None
    inside_out: bool | None = None


class Garment(BaseModel):
    id: str = Field(description='"g1", "g2"… stable within one session')
    category: Category
    color: str
    pattern: Pattern
    formality: Literal[1, 2, 3, 4, 5] = Field(description="1 home/gym … 5 formal")
    tactile_cue: str = Field(description='what the hand can feel: "buttons on the collar"')
    position: Position
    stain: Stain
    cleaning_tip: str | None = None
    condition: Condition | None = None


class Inventory(BaseModel):
    items: list[Garment]
    count: int
    frame_issues: list[str] = Field(description='e.g. "item cut off at right edge"')

    @model_validator(mode="after")
    def count_matches_items(self) -> "Inventory":
        if self.count != len(self.items):
            raise ValueError("count must equal the number of items")
        return self


class Recommendation(BaseModel):
    outfit: list[str] = Field(description="garment ids from the inventory")
    rationale: str
    warnings: list[str]
    alternatives: list[list[str]] | None = None


class Weather(BaseModel):
    now_c: float
    min_c: float
    max_c: float
    evening_c: float
    rain_prob: Unit


class AnalyzeRequest(BaseModel):
    image_b64: str = Field(min_length=1, max_length=MAX_IMAGE_B64_CHARS)
    lang: Lang = "el"


class RecommendRequest(BaseModel):
    occasion: str = Field(min_length=1, max_length=200)
    mood: str | None = None
    weather: Weather | None = None
    inventory: Inventory
    lang: Lang = "el"


class Health(BaseModel):
    status: Literal["ok"] = "ok"
    mock: bool
