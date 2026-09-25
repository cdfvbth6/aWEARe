"""aWEARe api: stateless FastAPI.

Privacy (golden rule 2): images arrive as base64 in JSON and stay in memory. Never log request bodies,
images or transcripts; log only method, path, status, timing and error types.
"""

import logging
import os
import time
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from models import AnalyzeRequest, Health, Inventory, Recommendation, RecommendRequest

FIXTURES = Path(__file__).resolve().parent.parent / "contracts" / "fixtures"
DEFAULT_ORIGINS = "http://localhost:5173"

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
log = logging.getLogger("awear")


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

    app = FastAPI(title="aWEARe api", version="0")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type"],
    )
    fixtures = load_fixtures() if mock else None

    @app.middleware("http")
    async def log_timing(request: Request, call_next):
        start = time.perf_counter()
        try:
            response = await call_next(request)
        except Exception as error:
            log.error("%s %s failed: %s", request.method, request.url.path, type(error).__name__)
            raise
        ms = (time.perf_counter() - start) * 1000
        log.info("%s %s %d %.0fms", request.method, request.url.path, response.status_code, ms)
        return response

    @app.exception_handler(RequestValidationError)
    async def validation_error(_: Request, error: RequestValidationError):
        # FastAPI's default echoes the invalid input back: that could be a whole image.
        detail = [{"loc": e["loc"], "msg": e["msg"], "type": e["type"]} for e in error.errors()]
        return JSONResponse(status_code=422, content={"detail": detail})

    def require_fixtures() -> tuple[Inventory, Recommendation]:
        if fixtures is None:
            raise HTTPException(status_code=503, detail="AI not connected yet: run with MOCK=1")
        return fixtures

    @app.get("/api/health")
    def health() -> Health:
        return Health(mock=mock)

    @app.post("/api/analyze", response_model_exclude_none=True)
    def analyze(request: AnalyzeRequest) -> Inventory:
        return require_fixtures()[0]

    @app.post("/api/recommend", response_model_exclude_none=True)
    def recommend(request: RecommendRequest) -> Recommendation:
        return require_fixtures()[1]

    return app


app = create_app()
