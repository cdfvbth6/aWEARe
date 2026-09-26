"""aWEARe api: stateless FastAPI.

Privacy (golden rule 2): images arrive as base64 in JSON and stay in memory. Never log request bodies,
images or transcripts; log only method, path, status, timing and error codes.
"""

import os
import time

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from starlette.exceptions import HTTPException as StarletteHTTPException

from ai.analyze import analyze_frames
from ai.care import plan_care
from ai.care_label import read_care_label
from ai.live import look
from ai.llm import AiError, check_ai, key_hint, synthesize
from ai.recommend import recommend_outfit
from ai.stain import locate_stain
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
    SpeakRequest,
    StainRequest,
    StainSpot,
)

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


def create_app(origins: list[str] | None = None) -> FastAPI:
    if origins is None:
        origins = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", DEFAULT_ORIGINS).split(",") if o.strip()]

    app = FastAPI(title="aWEARe api", version="0.1")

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
        return Health(commit=commit, ai=check_ai() if ai else None, key=key_hint() if ai else None)

    @app.post("/api/analyze", response_model_exclude_none=True, responses=ERROR_RESPONSES)
    def analyze(request: AnalyzeRequest) -> Inventory:
        return analyze_frames(request)

    @app.post("/api/recommend", response_model_exclude_none=True, responses=ERROR_RESPONSES)
    def recommend(request: RecommendRequest) -> Recommendation:
        return recommend_outfit(request)

    @app.post("/api/care-label", response_model_exclude_none=True, responses=ERROR_RESPONSES)
    def care_label(request: CareLabelRequest) -> CareLabel:
        return read_care_label(request)

    @app.post("/api/live", responses=ERROR_RESPONSES)
    def live(request: LiveRequest) -> LiveView:
        """Framing feedback while the user films; the web client calls it every few seconds."""
        return look(request)

    @app.post("/api/stain", responses=ERROR_RESPONSES)
    def stain(request: StainRequest) -> StainSpot:
        """The grid cell of a stain on a close-up, so the web can guide the user's fingertip to it."""
        return locate_stain(request)

    @app.post("/api/care", responses=ERROR_RESPONSES)
    def care(request: CareRequest) -> CarePlan:
        """How to wash each garment, and the machine loads: whites never go in with darks."""
        return plan_care(request)

    @app.post("/api/speak", response_class=Response, responses={200: {"content": {"audio/wav": {}}}, **ERROR_RESPONSES})
    def speak(request: SpeakRequest) -> Response:
        """One utterance in Gemini's voice, as WAV. The web falls back to the browser's voice when this fails."""
        return Response(content=synthesize(request.text, request.lang), media_type="audio/wav")

    return app


app = create_app()
