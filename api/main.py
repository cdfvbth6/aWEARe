"""aWEARe api: stateless FastAPI.

Privacy (golden rule 2): images arrive as base64 in JSON and stay in memory. Never log request bodies,
images or transcripts; log only method, path, status, timing and error codes.
"""

import logging
import os
import time
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from models import (
    MAX_IMAGE_B64_CHARS,
    RETRYABLE,
    AnalyzeRequest,
    ApiError,
    ErrorCode,
    Health,
    Inventory,
    Recommendation,
    RecommendRequest,
    assign_ids,
)

FIXTURES = Path(__file__).resolve().parent.parent / "contracts" / "fixtures"
DEFAULT_ORIGINS = "http://localhost:5173"
# The image plus a little JSON around it; larger bodies are refused before they are read.
MAX_BODY_BYTES = MAX_IMAGE_B64_CHARS + 64_000

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
log = logging.getLogger("awear")

# Every failure status the api can return, all with an ApiError body.
ERROR_RESPONSES = {status: {"model": ApiError} for status in (400, 413, 422, 500, 503, 504)}


class ApiException(Exception):
    def __init__(self, status: int, code: ErrorCode):
        self.status = status
        self.code = code


def error_response(status: int, code: ErrorCode) -> JSONResponse:
    body = ApiError(code=code, retryable=code in RETRYABLE)
    return JSONResponse(status_code=status, content=body.model_dump(mode="json"))


def load_fixtures() -> tuple[Inventory, Recommendation]:
    """Validated at startup, so fixtures can never drift from the contract."""
    inventory = Inventory.model_validate_json((FIXTURES / "analyze.json").read_text(encoding="utf-8"))
    recommendation = Recommendation.model_validate_json((FIXTURES / "recommend.json").read_text(encoding="utf-8"))
    return inventory, recommendation


def create_app(mock: bool | None = None, origins: list[str] | None = None) -> FastAPI:
    if mock is None:
        mock = os.getenv("MOCK") == "1"
    if origins is None:
        origins = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", DEFAULT_ORIGINS).split(",") if o.strip()]

    app = FastAPI(title="aWEARe api", version="0.1")
    fixtures = load_fixtures() if mock else None

    @app.middleware("http")
    async def guard_and_time(request: Request, call_next):
        start = time.perf_counter()
        if int(request.headers.get("content-length") or 0) > MAX_BODY_BYTES:
            response = error_response(413, ErrorCode.BAD_IMAGE)
        else:
            try:
                response = await call_next(request)
            except Exception as error:
                log.error("%s %s failed: %s", request.method, request.url.path, type(error).__name__)
                response = error_response(500, ErrorCode.INTERNAL)
        ms = (time.perf_counter() - start) * 1000
        log.info("%s %s %d %.0fms", request.method, request.url.path, response.status_code, ms)
        return response

    # Added after the middleware above so it wraps it and error responses still carry CORS headers.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type"],
    )

    @app.exception_handler(ApiException)
    async def api_exception(_: Request, error: ApiException):
        return error_response(error.status, error.code)

    @app.exception_handler(RequestValidationError)
    async def validation_error(_: Request, error: RequestValidationError):
        # Never echo the input back: it could be a whole image.
        about_image = any("image_b64" in e["loc"] for e in error.errors())
        return error_response(422, ErrorCode.BAD_IMAGE if about_image else ErrorCode.BAD_REQUEST)

    @app.exception_handler(StarletteHTTPException)
    async def http_error(_: Request, error: StarletteHTTPException):
        return error_response(error.status_code, ErrorCode.BAD_REQUEST)

    def require_fixtures() -> tuple[Inventory, Recommendation]:
        if fixtures is None:
            raise ApiException(503, ErrorCode.UPSTREAM_UNAVAILABLE)
        return fixtures

    @app.get("/api/health")
    def health() -> Health:
        return Health(mock=mock)

    @app.post("/api/analyze", response_model_exclude_none=True, responses=ERROR_RESPONSES)
    def analyze(request: AnalyzeRequest) -> Inventory:
        inventory = require_fixtures()[0]
        return Inventory(items=assign_ids(inventory.items), frame_issues=inventory.frame_issues)

    @app.post("/api/recommend", response_model_exclude_none=True, responses=ERROR_RESPONSES)
    def recommend(request: RecommendRequest) -> Recommendation:
        return require_fixtures()[1]

    return app


app = create_app()
