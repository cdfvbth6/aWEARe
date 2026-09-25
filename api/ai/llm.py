"""The only way the api talks to a language model. Provider-agnostic entry point: `complete()`.

Configured by env: LLM_PROVIDER (default "anthropic"), LLM_MODEL (default "claude-opus-5") for analyze and
recommend, LLM_LIVE_MODEL (default "claude-haiku-4-5") for the live view while filming.
"""

import os
import time
from collections.abc import Callable, Sequence
from typing import TypeVar

import anthropic
from pydantic import BaseModel

from models import ErrorCode

T = TypeVar("T", bound=BaseModel)
Image = tuple[str, str]  # (media type, base64 data)

PROVIDER = os.getenv("LLM_PROVIDER", "anthropic")
MODEL = os.getenv("LLM_MODEL", "claude-opus-5")
# A view that arrives late is useless: the user has moved on. [PROVISIONAL]
LIVE_MODEL = os.getenv("LLM_LIVE_MODEL", "claude-haiku-4-5")
# The web client gives up at 30 s (API_TIMEOUT_MS in web/src/api/client.ts): answer, even with an error, before.
DEADLINE_S = 25.0
# A retry that can't finish in time only turns a clear error into a timeout.
MIN_RETRY_S = 6.0
MAX_TOKENS = 8000


class AiError(Exception):
    def __init__(self, code: ErrorCode):
        super().__init__(code.value)
        self.code = code


class InvalidOutput(Exception):
    """The model answered, but the answer breaks a rule. Triggers the single retry."""


def complete(
    *,
    system: str,
    prompt: str,
    output: type[T],
    effort: str | None,
    model: str = MODEL,
    images: Sequence[Image] = (),
    check: Callable[[T], None] | None = None,
    deadline_s: float = DEADLINE_S,
    retry: bool = True,
) -> T:
    """One structured answer, validated against `output` and `check`, retried once within `deadline_s`
    unless `retry` is False.

    `effort` None is for a fast model without reasoning (Haiku 4.5 takes no effort and no adaptive thinking).
    """
    call = _PROVIDERS[PROVIDER]
    deadline = time.monotonic() + deadline_s
    failure = ErrorCode.LLM_INVALID_JSON
    for attempt in range(2 if retry else 1):
        remaining = deadline - time.monotonic()
        if attempt and remaining < MIN_RETRY_S:
            break
        try:
            result = call(system, prompt, output, model, effort, images, remaining)
            if check:
                check(result)
            return result
        except InvalidOutput:
            failure = ErrorCode.LLM_INVALID_JSON
        except AiError as error:
            if error.code != ErrorCode.UPSTREAM_UNAVAILABLE:
                raise
            failure = error.code
    raise AiError(failure)


_anthropic_client: anthropic.Anthropic | None = None


def _call_anthropic(
    system: str,
    prompt: str,
    output: type[T],
    model: str,
    effort: str | None,
    images: Sequence[Image],
    timeout: float,
) -> T:
    global _anthropic_client
    if _anthropic_client is None:
        # Credentials from ANTHROPIC_API_KEY (backend env only). Retries are ours, inside the deadline.
        _anthropic_client = anthropic.Anthropic(max_retries=0)

    # Frames first, in order: the prompt refers to "the first frame".
    content: list[dict] = [
        {"type": "image", "source": {"type": "base64", "media_type": media_type, "data": data}}
        for media_type, data in images
    ]
    content.append({"type": "text", "text": prompt})

    # A fast model (effort None) takes none of these: they would be rejected.
    reasoning: dict = (
        {}
        if effort is None
        else {
            "thinking": {"type": "adaptive"},
            "output_config": {"effort": effort},
            # If a safety classifier declines, the api re-runs the request on its recommended fallback model.
            "betas": ["server-side-fallback-2026-07-01"],
            "fallbacks": "default",
        }
    )
    try:
        response = _anthropic_client.beta.messages.parse(
            model=model,
            max_tokens=MAX_TOKENS,
            system=system,
            messages=[{"role": "user", "content": content}],
            output_format=output,
            timeout=timeout,
            **reasoning,
        )
    except anthropic.APITimeoutError as error:
        raise AiError(ErrorCode.TIMEOUT) from error
    except (anthropic.APIConnectionError, anthropic.RateLimitError) as error:
        raise AiError(ErrorCode.UPSTREAM_UNAVAILABLE) from error
    except anthropic.APIStatusError as error:
        code = ErrorCode.UPSTREAM_UNAVAILABLE if error.status_code >= 500 else ErrorCode.LLM_FAILED
        raise AiError(code) from error
    except ValueError as error:  # the answer did not parse into `output`
        raise InvalidOutput from error

    if response.stop_reason == "refusal":
        raise AiError(ErrorCode.LLM_FAILED)
    if response.stop_reason == "max_tokens" or response.parsed_output is None:
        raise InvalidOutput
    return response.parsed_output


_PROVIDERS: dict[str, Callable] = {"anthropic": _call_anthropic}
