"""The only way the api talks to a language model, through `complete()`.

LLM_PROVIDER picks it: "anthropic" (default: Claude Sonnet 5, with Haiku 4.5 for the live view and as the
fallback; key in ANTHROPIC_API_KEY) or
"gemini" (key in GEMINI_API_KEY; its free tier lets Google use what we send). LLM_MODEL is for analyze,
recommend, care, care labels and stains, LLM_FALLBACK_MODEL for the retry when that one is busy,
LLM_LIVE_MODEL for the live view while filming; each defaults per provider (`DEFAULTS`).
"""

import base64
import math
import os
import re
import time
from collections.abc import Callable, Sequence
from typing import TypeVar

import anthropic
import httpx
from google import genai
from google.genai import errors as genai_errors
from google.genai import types as genai_types
from pydantic import BaseModel, ValidationError

from logs import log_model_call
from models import AiStatus, ErrorCode

T = TypeVar("T", bound=BaseModel)
Image = tuple[str, str]  # (media type, base64 data)

PROVIDER = os.getenv("LLM_PROVIDER", "anthropic")
# (main, fallback, live) per provider. Gemini: the newest model is the first to answer 503 to the free tier,
# so the retry goes elsewhere. A view that arrives late is useless, so live is the fastest model. [PROVISIONAL]
DEFAULTS: dict[str, tuple[str, str, str]] = {
    # Sonnet recognises garments and stains better than Haiku (the team's phone test); Haiku stays where speed
    # matters, and takes over when Sonnet is busy.
    "anthropic": ("claude-sonnet-5", "claude-haiku-4-5-20251001", "claude-haiku-4-5-20251001"),
    "gemini": ("gemini-3.8-flash", "gemini-3.5-flash", "gemini-3.5-flash-lite"),
}
MODEL = os.getenv("LLM_MODEL", DEFAULTS[PROVIDER][0])
FALLBACK_MODEL = os.getenv("LLM_FALLBACK_MODEL", DEFAULTS[PROVIDER][1])
LIVE_MODEL = os.getenv("LLM_LIVE_MODEL", DEFAULTS[PROVIDER][2])
# The web client gives up at 30 s (API_TIMEOUT_MS in web/src/api/client.ts): answer, even with an error, before.
DEADLINE_S = 25.0
# A retry that can't finish in time only turns a clear error into a timeout.
MIN_RETRY_S = 6.0
# A busy model can hang until the deadline (504 DEADLINE_EXCEEDED): the first attempt leaves this much for the
# fallback. [PROVISIONAL]
FALLBACK_RESERVE_S = 8.0
# Google's advice for 429 and 503: wait a little before trying again.
BACKOFF_S = 1.0
_sleep = time.sleep  # replaced in tests
MAX_TOKENS = 8000
# Gemini refuses a request whose declared deadline is shorter (400 INVALID_ARGUMENT); ours stays shorter.
MIN_SERVER_TIMEOUT_S = 10


class AiError(Exception):
    def __init__(self, code: ErrorCode, upstream: str = ""):
        super().__init__(code.value)
        self.code = code
        self.upstream = upstream  # the provider's HTTP status and status name, for the log only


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
    unless `retry` is False. A retry after a busy upstream, or after the main model rejects the request as
    malformed (400), goes to FALLBACK_MODEL: on 2026-09-26 Sonnet 5 rejected every call at effort "low"
    (recommend, care, stain) while Haiku, which takes no effort, had answered them.

    `effort` ("low", "medium", "high") sets the thinking level where the model takes one; None leaves it to
    the model, for the fast live view. Haiku 4.5 takes none.
    """
    deadline = time.monotonic() + deadline_s
    failure = ErrorCode.LLM_INVALID_JSON
    attempts = 2 if retry else 1
    for attempt in range(attempts):
        remaining = deadline - time.monotonic()
        if attempt and remaining < MIN_RETRY_S:
            break
        started, outcome = time.monotonic(), "ok"
        timeout = remaining - FALLBACK_RESERVE_S if retry and not attempt else remaining
        try:
            result = _call(system, prompt, output, model, effort, images, timeout)
            if check:
                check(result)
            return result
        except InvalidOutput:
            outcome, failure = "invalid_output", ErrorCode.LLM_INVALID_JSON
        except AiError as error:
            outcome, failure = f"{error.code.value} {error.upstream}".rstrip(), error.code
            rejected = error.code == ErrorCode.LLM_FAILED and error.upstream.startswith("400")
            if error.code != ErrorCode.UPSTREAM_UNAVAILABLE and not (rejected and model != FALLBACK_MODEL):
                raise
        finally:
            log_model_call(model, outcome, (time.monotonic() - started) * 1000)
        if failure in (ErrorCode.UPSTREAM_UNAVAILABLE, ErrorCode.LLM_FAILED) and attempt + 1 < attempts:
            model = FALLBACK_MODEL
            _sleep(max(0.0, min(BACKOFF_S, deadline - time.monotonic() - MIN_RETRY_S)))
    raise AiError(failure)


def _call(
    system: str,
    prompt: str,
    output: type[T],
    model: str,
    effort: str | None,
    images: Sequence[Image],
    timeout: float,
) -> T:
    """One attempt at the configured provider."""
    call = _call_anthropic if PROVIDER == "anthropic" else _call_gemini
    return call(system, prompt, output, model, effort, images, timeout)


_anthropic_client: anthropic.Anthropic | None = None


def _anthropic() -> anthropic.Anthropic:
    global _anthropic_client
    if _anthropic_client is None:
        # Credentials from ANTHROPIC_API_KEY (backend env only); a stray space or newline from pasting is cut.
        key = (os.getenv("ANTHROPIC_API_KEY") or "").strip()
        if not key:
            # Not set in the Vercel dashboard yet: a clear line in the logs instead of a crash.
            raise AiError(ErrorCode.LLM_FAILED, "no ANTHROPIC_API_KEY")
        # Retries are ours, inside the deadline.
        _anthropic_client = anthropic.Anthropic(api_key=key, max_retries=0)
    return _anthropic_client


def _anthropic_reason(error: anthropic.APIStatusError) -> str:
    """The provider's own reason for a refusal, for the log: its error type and message, which describe the
    account or the request's shape (e.g. "Your credit balance is too low"), never its content."""
    body = error.body if isinstance(error.body, dict) else {}
    detail = body.get("error") if isinstance(body.get("error"), dict) else {}
    return f"{error.status_code} {detail.get('type', type(error).__name__)}: {str(detail.get('message', ''))[:160]}"


def _call_anthropic(
    system: str,
    prompt: str,
    output: type[T],
    model: str,
    effort: str | None,
    images: Sequence[Image],
    timeout: float,
) -> T:
    client = _anthropic()
    # Frames first, in order: the prompt refers to "the first frame".
    content: list[dict] = [
        {"type": "image", "source": {"type": "base64", "media_type": media_type, "data": data}}
        for media_type, data in images
    ]
    content.append({"type": "text", "text": prompt})
    # Haiku takes neither adaptive thinking nor effort: they would be rejected.
    reasoning: dict = (
        {}
        if effort is None or "haiku" in model
        else {"thinking": {"type": "adaptive"}, "output_config": {"effort": effort}}
    )
    try:
        response = client.messages.parse(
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
    except anthropic.APIConnectionError as error:
        raise AiError(ErrorCode.UPSTREAM_UNAVAILABLE) from error
    except anthropic.APIStatusError as error:
        # 429 (rate limit) and 5xx, 529 overloaded included, are worth one retry.
        busy = error.status_code == 429 or error.status_code >= 500
        code = ErrorCode.UPSTREAM_UNAVAILABLE if busy else ErrorCode.LLM_FAILED
        raise AiError(code, _anthropic_reason(error)) from error
    except (ValueError, ValidationError) as error:  # the answer did not parse into `output`
        raise InvalidOutput from error

    if response.stop_reason == "refusal":
        raise AiError(ErrorCode.LLM_FAILED, "refusal")
    if response.stop_reason == "max_tokens" or response.parsed_output is None:
        raise InvalidOutput
    return response.parsed_output


_gemini_client: genai.Client | None = None


def _call_gemini(
    system: str,
    prompt: str,
    output: type[T],
    model: str,
    effort: str | None,
    images: Sequence[Image],
    timeout: float,
) -> T:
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
    thinking = (
        None if effort is None else genai_types.ThinkingConfig(thinking_level=genai_types.ThinkingLevel(effort.upper()))
    )

    try:
        response = _gemini_client.models.generate_content(
            model=model,
            contents=parts,
            config=genai_types.GenerateContentConfig(
                system_instruction=system,
                response_mime_type="application/json",
                # JSON Schema, not response_schema: the latter refuses enums of numbers (formality 1 to 5).
                response_json_schema=output.model_json_schema(),
                thinking_config=thinking,
                max_output_tokens=MAX_TOKENS,
                http_options=genai_types.HttpOptions(
                    timeout=int(timeout * 1000),  # milliseconds, how long we wait
                    headers={"X-Server-Timeout": str(max(MIN_SERVER_TIMEOUT_S, math.ceil(timeout)))},
                ),
            ),
        )
    except httpx.TimeoutException as error:
        raise AiError(ErrorCode.TIMEOUT) from error
    except httpx.TransportError as error:
        raise AiError(ErrorCode.UPSTREAM_UNAVAILABLE) from error
    except genai_errors.APIError as error:
        # 429 is also the free tier's quota: worth one retry, then the user can try again later.
        busy = error.code == 429 or error.code >= 500
        # Only the status goes to the log: a wrong model name (404), a bad key (400, 403) or the quota (429)
        # all sound the same to the user.
        upstream = f"{error.code} {error.status or ''}".rstrip()
        raise AiError(ErrorCode.UPSTREAM_UNAVAILABLE if busy else ErrorCode.LLM_FAILED, upstream) from error

    finish = response.candidates[0].finish_reason if response.candidates else None
    if finish == genai_types.FinishReason.MAX_TOKENS:
        raise InvalidOutput
    if finish != genai_types.FinishReason.STOP:  # blocked by a safety filter, or no answer at all
        raise AiError(ErrorCode.LLM_FAILED, f"finish {finish.name if finish else None}")
    try:
        return output.model_validate_json(response.text or "")
    except ValidationError as error:
        raise InvalidOutput from error


# `/api/health?ai=1`: one tiny call, cached so that the public endpoint can never cost more than a call a minute.
CHECK_TTL_S = 60.0
_checked: tuple[float, AiStatus] | None = None
# What a key looks like once a stray space is cut: anything else was pasted wrong (quotes, "NAME=", a hidden
# character from a chat or a document).
KEY_SHAPE = {"anthropic": re.compile(r"sk-ant-[A-Za-z0-9_-]{20,}"), "gemini": re.compile(r"[A-Za-z0-9_-]{20,}")}


def _key() -> str:
    return (os.getenv("ANTHROPIC_API_KEY" if PROVIDER == "anthropic" else "GEMINI_API_KEY") or "").strip()


def key_hint() -> str | None:
    """The key the backend really has, masked the way the provider's console shows it (the first 16 and the last
    4 characters) plus its length, so the team can compare it with the console. Never more of it."""
    key = _key()
    return f"{key[:16]}...{key[-4:]}, {len(key)} characters" if key else None


def check_ai() -> AiStatus:
    """Whether the configured provider answers, as a code. Spends a few tokens at most once a minute."""
    global _checked
    now = time.monotonic()
    if _checked is None or now - _checked[0] >= CHECK_TTL_S:
        key = _key()
        if not key:
            status = AiStatus.NO_KEY
        elif not KEY_SHAPE[PROVIDER].fullmatch(key):
            status = AiStatus.MALFORMED_KEY
        else:
            status = _check_anthropic() if PROVIDER == "anthropic" else _check_gemini()
        _checked = (now, status)
    return _checked[1]


def _status(code: int, message: str) -> AiStatus:
    if code == 429 or code >= 500:
        return AiStatus.BUSY
    if "credit" in message.lower() or "billing" in message.lower():
        return AiStatus.NO_CREDITS
    if code == 401 or "api key" in message.lower():
        return AiStatus.INVALID_KEY
    return {403: AiStatus.NO_ACCESS, 404: AiStatus.MODEL_NOT_FOUND}.get(code, AiStatus.BAD_REQUEST)


def _check_anthropic() -> AiStatus:
    try:
        _anthropic().messages.create(
            model=MODEL, max_tokens=1, messages=[{"role": "user", "content": "ok"}], timeout=10.0
        )
    except AiError:
        return AiStatus.NO_KEY
    except anthropic.APIStatusError as error:
        body = error.body if isinstance(error.body, dict) else {}
        detail = body.get("error") if isinstance(body.get("error"), dict) else {}
        return _status(error.status_code, str(detail.get("message", "")))
    except anthropic.APIConnectionError:  # timeouts included
        return AiStatus.UNREACHABLE
    return AiStatus.OK


def _check_gemini() -> AiStatus:
    if not os.getenv("GEMINI_API_KEY"):
        return AiStatus.NO_KEY
    try:
        _call_gemini("Answer with an empty JSON object.", "ok", _Empty, MODEL, None, (), 10.0)
    except InvalidOutput:
        return AiStatus.OK  # it answered: that is all the check needs
    except AiError as error:
        status = error.upstream.split(" ")[0]
        if status.isdigit():
            return _status(int(status), error.upstream)
        # No HTTP status: a timeout or no connection, or an answer that only stopped early.
        return AiStatus.OK if error.code == ErrorCode.LLM_FAILED else AiStatus.UNREACHABLE
    return AiStatus.OK


class _Empty(BaseModel):
    pass

