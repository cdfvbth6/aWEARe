"""The only logging entry point for the api (golden rule 2).

It accepts a fixed set of fields, none of which can carry request data, images or transcripts.
`print` is banned by ruff (T20), so nothing else can write to the logs by accident.
"""

import logging

from models import ErrorCode

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
_log = logging.getLogger("awear")


def log_request(
    route: str,
    status: int,
    duration_ms: float,
    error_code: ErrorCode | None = None,
    error_type: str | None = None,
) -> None:
    fields = f"{route} {status} {duration_ms:.0f}ms"
    if error_code:
        fields += f" code={error_code.value}"
    if error_type:
        fields += f" error={error_type}"
    _log.log(logging.ERROR if status >= 500 else logging.INFO, fields)


def log_model_call(model: str, outcome: str, duration_ms: float) -> None:
    """One attempt at a model: "ok", "invalid_output", or our error code plus the provider's HTTP status and
    status name (e.g. "upstream_unavailable 503 UNAVAILABLE"). Never the provider's message."""
    _log.info(f"model {model} {outcome} {duration_ms:.0f}ms")
