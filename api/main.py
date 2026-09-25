"""aWEARe api: stateless FastAPI.

Privacy (golden rule 2): images arrive as base64 in JSON and stay in memory. Never log request bodies,
images or transcripts; log only method, path, status, timing and error codes.
"""

import os
import time
from pathlib import Path
from typing import NamedTuple

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from ai.analyze import analyze_frames
from ai.care import plan_care
from ai.care_label import read_care_label
from ai.laundry import care_plan
from ai.live import look, remember
from ai.llm import AiError, check_ai, key_hint
from ai.recommend import recommend_outfit
from ai.schemas import LlmCare
from ai.stain import locate_stain
from ai.stylist import day_rules, read_occasion
from logs import log_request
from models import (
    MAX_IMAGES_B64_CHARS,
    RETRYABLE,
    AnalyzeRequest,
    ApiError,
    CareLabel,
    CareLabelRequest,
    CarePlan,
    CareRequest,
    ErrorCode,
    Health,
    Inventory,
    LiveRequest,
    LiveView,
    Recommendation,
    RecommendRequest,
    ShopRequest,
    ShopSuggestions,
    StainRequest,
    StainSpot,
    Weather,
    assign_ids,
)
from services.weather import place_name
from shop.partners import load_catalog, suggest

FIXTURES = Path(__file__).resolve().parent / "fixtures"
DEFAULT_ORIGINS = "http://localhost:5173"
# The frames plus a little JSON around them; larger bodies are refused before they are read.
MAX_BODY_BYTES = MAX_IMAGES_B64_CHARS + 64_000

# Request fields that carry images: their validation errors are bad_image.
IMAGE_FIELDS = {"images_b64", "back_images_b64", "scan_images_b64", "image_b64"}
# Every failure status the api can return, all with an ApiError body.
ERROR_RESPONSES = {status: {"model": ApiError} for status in (400, 413, 422, 500, 502, 503, 504)}

AI_ERROR_STATUS = {
    ErrorCode.BAD_IMAGE: 422,
    ErrorCode.IMAGE_TOO_DARK: 422,
    ErrorCode.LLM_FAILED: 502,
    ErrorCode.LLM_INVALID_JSON: 502,
    ErrorCode.UPSTREAM_UNAVAILABLE: 503,
    ErrorCode.TIMEOUT: 504,
}


def error_response(status: int, code: ErrorCode) -> JSONResponse:
    body = ApiError(code=code, retryable=code in RETRYABLE)
    return JSONResponse(status_code=status, content=body.model_dump(mode="json"))


class Fixtures(NamedTuple):
    """What MOCK=1 answers, one file each in api/fixtures/."""

    inventory: Inventory
    recommendation: Recommendation
    care_label: CareLabel
    live_view: LiveView
    weather: Weather
    stain_spot: StainSpot
    care: LlmCare  # per-garment advice; the laundry rules still run on it, as without MOCK


def load_fixtures() -> Fixtures:
    """Validated at startup, so fixtures can never drift from the contract."""

    def read(name: str) -> str:
        return (FIXTURES / f"{name}.json").read_text(encoding="utf-8")

    return Fixtures(
        inventory=Inventory.model_validate_json(read("analyze")),
        recommendation=Recommendation.model_validate_json(read("recommend")),
        care_label=CareLabel.model_validate_json(read("care_label")),
        live_view=LiveView.model_validate_json(read("live")),
        weather=Weather.model_validate_json(read("weather")),
        stain_spot=StainSpot.model_validate_json(read("stain")),
        care=LlmCare.model_validate_json(read("care")),
    )


def create_app(mock: bool | None = None, origins: list[str] | None = None) -> FastAPI:
    if mock is None:
        mock = os.getenv("MOCK") == "1"
    if origins is None:
        origins = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", DEFAULT_ORIGINS).split(",") if o.strip()]

    app = FastAPI(title="aWEARe api", version="0.1")
    fixtures = load_fixtures() if mock else None
    catalog = load_catalog()

    @app.middleware("http")
    async def guard_and_time(request: Request, call_next):
        start = time.perf_counter()
        route = f"{request.method} {request.url.path}"
        error_type = None
        if int(request.headers.get("content-length") or 0) > MAX_BODY_BYTES:
            response = error_response(413, ErrorCode.BAD_IMAGE)
        else:
            try:
                response = await call_next(request)
            except Exception as error:  # noqa: BLE001  last resort: any crash becomes a typed 500
                error_type = type(error).__name__
                response = error_response(500, ErrorCode.INTERNAL)
        log_request(route, response.status_code, (time.perf_counter() - start) * 1000, error_type=error_type)
        return response

    # Added after the middleware above so it wraps it and error responses still carry CORS headers.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type"],
    )

    @app.exception_handler(AiError)
    async def ai_error(_: Request, error: AiError):
        return error_response(AI_ERROR_STATUS.get(error.code, 500), error.code)

    @app.exception_handler(RequestValidationError)
    async def validation_error(_: Request, error: RequestValidationError):
        # Never echo the input back: it could be a whole image.
        about_image = any(IMAGE_FIELDS & set(e["loc"]) for e in error.errors())
        return error_response(422, ErrorCode.BAD_IMAGE if about_image else ErrorCode.BAD_REQUEST)

    @app.exception_handler(StarletteHTTPException)
    async def http_error(_: Request, error: StarletteHTTPException):
        return error_response(error.status_code, ErrorCode.BAD_REQUEST)

    @app.get("/api/health")
    def health(ai: bool = False) -> Health:
        # Set by Vercel on every deploy: tells which commit answers, e.g. after a push.
        commit = (os.getenv("VERCEL_GIT_COMMIT_SHA") or "")[:7] or None
        # ?ai=1 also asks the model provider, so a missing key or credit shows without the Vercel logs.
        return Health(mock=mock, commit=commit, ai=check_ai() if ai else None, key=key_hint() if ai else None)

    @app.post("/api/analyze", response_model_exclude_none=True, responses=ERROR_RESPONSES)
    def analyze(request: AnalyzeRequest) -> Inventory:
        if fixtures is None:
            return analyze_frames(request)
        inventory = fixtures.inventory
        return Inventory(items=assign_ids(inventory.items), frame_issues=inventory.frame_issues)

    @app.post("/api/recommend", response_model_exclude_none=True, responses=ERROR_RESPONSES)
    def recommend(request: RecommendRequest) -> Recommendation:
        if fixtures is None:
            return recommend_outfit(request)
        # The fixture forecast, named after the place the user gave, through the same weather rules.
        weather = fixtures.weather.model_copy(update={"place": place_name(request.place)}) if request.place else None
        occasion = read_occasion(request.occasion)
        return day_rules(fixtures.recommendation, request.inventory, weather, request.lang, occasion)

    @app.post("/api/care-label", response_model_exclude_none=True, responses=ERROR_RESPONSES)
    def care_label(request: CareLabelRequest) -> CareLabel:
        return fixtures.care_label if fixtures else read_care_label(request)

    @app.post("/api/live", responses=ERROR_RESPONSES)
    def live(request: LiveRequest) -> LiveView:
        """Framing feedback while the user films; the web client calls it every few seconds."""
        if fixtures is None:
            return look(request)
        # The fixture's garments, in order, are garments 1, 2, 3…: the ones the web already knows are matched.
        known = {g.number for g in request.seen}
        garments = [
            g.model_copy(update={"seen_as": n if n in known else None})
            for n, g in enumerate(fixtures.live_view.garments, start=1)
        ]
        return remember(fixtures.live_view.model_copy(update={"garments": garments}), request.seen)

    @app.post("/api/stain", responses=ERROR_RESPONSES)
    def stain(request: StainRequest) -> StainSpot:
        """The grid cell of a stain on a close-up, so the web can guide the user's fingertip to it."""
        return fixtures.stain_spot if fixtures else locate_stain(request)

    @app.post("/api/care", responses=ERROR_RESPONSES)
    def care(request: CareRequest) -> CarePlan:
        """How to wash each garment, and the machine loads: whites never go in with darks."""
        return care_plan(request.inventory, fixtures.care.garments) if fixtures else plan_care(request)

    @app.post("/api/shop", responses=ERROR_RESPONSES)
    def shop(request: ShopRequest) -> ShopSuggestions:
        """Partner offers for what the user's clothes could not cover; the same with or without MOCK (no model)."""
        return suggest(catalog, request)

    return app


app = create_app()
