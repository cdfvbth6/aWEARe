"""The only way the api talks to a language model. Provider-agnostic entry point: `complete()`.

Configured by env: LLM_PROVIDER ("anthropic" by default, or "gemini") and LLM_MODEL (default per provider).
"""

import base64
import os
import time
from collections.abc import Callable, Sequence
from typing import TypeVar

import anthropic
import httpx
from google import genai
from google.genai import errors as genai_errors
from google.genai import types as genai_types
from pydantic import BaseModel, ValidationError

from models import ErrorCode

T = TypeVar("T", bound=BaseModel)
Image = tuple[str, str]  # (media type, base64 data)

DEFAULT_MODELS = {"anthropic": "claude-opus-5", "gemini": "gemini-3.8-flash"}
PROVIDER = os.getenv("LLM_PROVIDER", "anthropic")
MODEL = os.getenv("LLM_MODEL") or DEFAULT_MODELS[PROVIDER]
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
    effort: str,
    images: Sequence[Image] = (),
    check: Callable[[T], None] | None = None,
) -> T:
    """One structured answer, validated against `output` and `check`, retried once within DEADLINE_S."""
    call = _PROVIDERS[PROVIDER]
    deadline = time.monotonic() + DEADLINE_S
    failure = ErrorCode.LLM_INVALID_JSON
    for attempt in range(2):
        remaining = deadline - time.monotonic()
        if attempt and remaining < MIN_RETRY_S:
            break
        try:
            result = call(system, prompt, output, effort, images, remaining)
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
    system: str, prompt: str, output: type[T], effort: str, images: Sequence[Image], timeout: float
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

    try:
        response = _anthropic_client.beta.messages.parse(
            model=MODEL,
            max_tokens=MAX_TOKENS,
            system=system,
            messages=[{"role": "user", "content": content}],
            output_format=output,
            thinking={"type": "adaptive"},
            output_config={"effort": effort},
            # If a safety classifier declines, the api re-runs the request on its recommended fallback model.
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
            timeout=timeout,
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


_gemini_client: genai.Client | None = None


def _call_gemini(system: str, prompt: str, output: type[T], effort: str, images: Sequence[Image], timeout: float) -> T:
    global _gemini_client
    if _gemini_client is None:
        # Credentials from GEMINI_API_KEY (backend env only). Retries are ours, inside the deadline.
        _gemini_client = genai.Client(
            http_options=genai_types.HttpOptions(retry_options=genai_types.HttpRetryOptions(attempts=1))
        )

    # Frames first, in order: the prompt refers to "the first frame".
    parts = [
        genai_types.Part.from_bytes(data=base64.b64decode(data), mime_type=media_type) for media_type, data in images
    ]
    parts.append(genai_types.Part.from_text(text=prompt))

    try:
        response = _gemini_client.models.generate_content(
            model=MODEL,
            contents=parts,
            config=genai_types.GenerateContentConfig(
                system_instruction=system,
                response_mime_type="application/json",
                response_schema=output,
                thinking_config=genai_types.ThinkingConfig(thinking_level=genai_types.ThinkingLevel(effort.upper())),
                max_output_tokens=MAX_TOKENS,
                http_options=genai_types.HttpOptions(timeout=int(timeout * 1000)),  # milliseconds
            ),
        )
    except httpx.TimeoutException as error:
        raise AiError(ErrorCode.TIMEOUT) from error
    except httpx.TransportError as error:
        raise AiError(ErrorCode.UPSTREAM_UNAVAILABLE) from error
    except genai_errors.APIError as error:
        # 429 is also the free tier's quota: worth one retry, then the user can try again later.
        busy = error.code == 429 or error.code >= 500
        raise AiError(ErrorCode.UPSTREAM_UNAVAILABLE if busy else ErrorCode.LLM_FAILED) from error

    finish = response.candidates[0].finish_reason if response.candidates else None
    if finish == genai_types.FinishReason.MAX_TOKENS:
        raise InvalidOutput
    if finish != genai_types.FinishReason.STOP:  # blocked by a safety filter, or no answer at all
        raise AiError(ErrorCode.LLM_FAILED)
    try:
        return output.model_validate_json(response.text or "")
    except ValidationError as error:
        raise InvalidOutput from error


_PROVIDERS: dict[str, Callable] = {"anthropic": _call_anthropic, "gemini": _call_gemini}
