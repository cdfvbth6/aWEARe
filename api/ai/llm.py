"""The only way the api talks to a language model, through `complete()`.

Google Gemini, key in GEMINI_API_KEY: a paid key (billing on), since the free tier lets Google use what we
send. LLM_MODEL is for analyze, recommend, care, care labels and stains, LLM_FALLBACK_MODEL for the retry when
that one is busy, LLM_LIVE_MODEL for the live view while filming.
"""

import base64
import io
import math
import os
import re
import time
import wave
from collections.abc import Callable, Iterator, Sequence
from contextlib import contextmanager
from typing import TypeVar

import httpx
from google import genai
from google.genai import errors as genai_errors
from google.genai import types as genai_types
from pydantic import BaseModel, ValidationError

from logs import log_model_call
from models import AiStatus, ErrorCode, Lang

T = TypeVar("T", bound=BaseModel)


def _models(name: str, default: str) -> list[str]:
    return [m.strip() for m in os.getenv(name, default).split(",") if m.strip()]


Image = tuple[str, str]  # (media type, base64 data)

# The newest stable Flash sees garments and stains best; the previous one takes over when it is busy. A view
# that arrives late is useless, so live is the fastest model. [PROVISIONAL]
MODEL = os.getenv("LLM_MODEL", "gemini-3.8-flash")
# When a model is busy (its rate or daily limit) or gone, the next newest takes over, as long as time allows:
# every current stable Flash, newest first. Comma-separated in the env.
FALLBACK_MODELS = _models("LLM_FALLBACK_MODELS", "gemini-3.7-flash,gemini-3.6-flash,gemini-3.5-flash")
LIVE_MODEL = os.getenv("LLM_LIVE_MODEL", "gemini-3.5-flash-lite")
# The app's voice (/api/speak): Gemini's speech model, instead of the browser's robotic one. Each speech model has
# its own daily limit (the lite one ran out in a day of testing), so a busy one hands over to the other.
# [PROVISIONAL] voice and models, by ear on the demo phone.
TTS_MODEL = os.getenv("LLM_TTS_MODEL", "gemini-3.8-flash-tts")
TTS_FALLBACK_MODELS = _models(
    "LLM_TTS_FALLBACK_MODELS", "gemini-3.8-flash-lite-tts,gemini-2.5-flash-preview-tts,gemini-3.1-flash-tts-preview"
)
VOICE = os.getenv("LLM_VOICE", "Sulafat")  # "warm", one of Gemini's prebuilt voices
TTS_TIMEOUT_S = 10.0
LANGUAGE_CODES = {"el": "el-GR", "en": "en-US"}
# Garments, stains and label symbols are small details: every image at high media resolution, 1120 tokens. That
# is also Gemini 3's default today; set here so a change of the default never lowers it. The live view keeps the
# default: [PROVISIONAL] medium (560 tokens) would halve its cost and speed it up, once checked on real filming.
DETAIL = genai_types.PartMediaResolution(level=genai_types.PartMediaResolutionLevel.MEDIA_RESOLUTION_HIGH)
# The web client gives up at 30 s (API_TIMEOUT_MS in web/src/api/client.ts): answer, even with an error, before.
DEADLINE_S = 25.0
# A retry that can't finish in time only turns a clear error into a timeout.
MIN_RETRY_S = 6.0
# A busy model can hang until the deadline (504 DEADLINE_EXCEEDED): the first attempt leaves this much for the
# fallback. [PROVISIONAL]
FALLBACK_RESERVE_S = 8.0
# The first attempt never waits longer than this: a model that hangs (504 DEADLINE_EXCEEDED after 15 s happened in
# rehearsal) must leave the fallback enough time to answer (about 7 s). [PROVISIONAL]
FIRST_TRY_MAX_S = 11.0
# Google's advice for 429 and 503: wait a little before trying again.
BACKOFF_S = 1.0
_sleep = time.sleep  # replaced in tests
MAX_TOKENS = 8000
# Gemini refuses a request whose declared deadline is shorter (400 INVALID_ARGUMENT); ours stays shorter.
MIN_SERVER_TIMEOUT_S = 10
# Schema keywords Gemini refuses with 400 INVALID_ARGUMENT: a list's maximum length failed every live view. The
# answer is still validated against the Pydantic model, so its limits hold.
REFUSED_SCHEMA_KEYWORDS = {"maxItems"}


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
    """One structured answer, validated against `output` and `check`, within `deadline_s`. With `retry`, an
    invalid answer is asked again once, and a busy or missing model hands over to the next of FALLBACK_MODELS.

    `effort` ("low", "medium", "high") sets the thinking level where the model takes one; None leaves it to
    the model, for the fast live view, whose images also go at the default resolution.
    """
    deadline = time.monotonic() + deadline_s
    failure = ErrorCode.LLM_INVALID_JSON
    fallbacks = list(FALLBACK_MODELS) if retry else []
    asked_again = not retry  # an invalid answer is asked again once
    attempt = 0
    while True:
        remaining = deadline - time.monotonic()
        if attempt and remaining < MIN_RETRY_S:
            break
        attempt += 1
        started, outcome = time.monotonic(), "ok"
        timeout = min(remaining - FALLBACK_RESERVE_S, FIRST_TRY_MAX_S) if retry and attempt == 1 else remaining
        try:
            result = _call(system, prompt, output, model, effort, images, timeout)
            if check:
                check(result)
            return result
        except InvalidOutput:
            outcome, failure = "invalid_output", ErrorCode.LLM_INVALID_JSON
            if asked_again:
                break
            asked_again = True
            continue
        except AiError as error:
            outcome, failure = f"{error.code.value} {error.upstream}".rstrip(), error.code
            if not _hand_over(error) or not fallbacks:
                raise
        finally:
            log_model_call(model, outcome, (time.monotonic() - started) * 1000)
        model = fallbacks.pop(0)
        _sleep(max(0.0, min(BACKOFF_S, deadline - time.monotonic() - MIN_RETRY_S)))
    raise AiError(failure)


def _hand_over(error: AiError) -> bool:
    """Worth another model: this one is busy (rate or daily limit, overload) or gone (404: retired, renamed)."""
    return error.code == ErrorCode.UPSTREAM_UNAVAILABLE or error.upstream.startswith("404")


def _call(
    system: str,
    prompt: str,
    output: type[T],
    model: str,
    effort: str | None,
    images: Sequence[Image],
    timeout: float,
) -> T:
    """One attempt at the model."""
    return _call_gemini(system, prompt, output, model, effort, images, timeout)


_gemini_client: genai.Client | None = None


def _gemini() -> genai.Client:
    global _gemini_client
    if _gemini_client is None:
        if not _key():
            # Not set in the Vercel dashboard yet: a clear line in the logs instead of a crash.
            raise AiError(ErrorCode.LLM_FAILED, "no GEMINI_API_KEY")
        # Retries are ours, inside the deadline.
        _gemini_client = genai.Client(
            api_key=_key(),
            http_options=genai_types.HttpOptions(retry_options=genai_types.HttpRetryOptions(attempts=1)),
        )
    return _gemini_client


@contextmanager
def _upstream_errors() -> Iterator[None]:
    """Gemini's failures as our codes, for every kind of call."""
    try:
        yield
    except httpx.TimeoutException as error:
        raise AiError(ErrorCode.TIMEOUT) from error
    except httpx.TransportError as error:
        raise AiError(ErrorCode.UPSTREAM_UNAVAILABLE) from error
    except genai_errors.APIError as error:
        # 429 is also the quota: worth one retry, then the user can try again later.
        busy = error.code == 429 or error.code >= 500
        # Only the status goes to the log: a wrong model name (404), a bad key (400, 403) or the quota (429)
        # all sound the same to the user.
        upstream = f"{error.code} {error.status or ''}".rstrip()
        raise AiError(ErrorCode.UPSTREAM_UNAVAILABLE if busy else ErrorCode.LLM_FAILED, upstream) from error


def _http(timeout: float) -> genai_types.HttpOptions:
    return genai_types.HttpOptions(
        timeout=int(timeout * 1000),  # milliseconds, how long we wait
        headers={"X-Server-Timeout": str(max(MIN_SERVER_TIMEOUT_S, math.ceil(timeout)))},
    )


def gemini_schema(output: type[BaseModel]) -> dict:
    """The JSON schema of `output` as Gemini accepts it: without REFUSED_SCHEMA_KEYWORDS."""

    def accepted(node: object) -> object:
        if isinstance(node, dict):
            return {key: accepted(value) for key, value in node.items() if key not in REFUSED_SCHEMA_KEYWORDS}
        if isinstance(node, list):
            return [accepted(value) for value in node]
        return node

    return accepted(output.model_json_schema())


def _call_gemini(
    system: str,
    prompt: str,
    output: type[T],
    model: str,
    effort: str | None,
    images: Sequence[Image],
    timeout: float,
) -> T:
    # Frames first, in order: the prompt refers to "the first frame".
    detail = None if effort is None else DETAIL
    parts = [
        genai_types.Part.from_bytes(data=base64.b64decode(data), mime_type=media_type, media_resolution=detail)
        for media_type, data in images
    ]
    parts.append(genai_types.Part.from_text(text=prompt))
    thinking = (
        None if effort is None else genai_types.ThinkingConfig(thinking_level=genai_types.ThinkingLevel(effort.upper()))
    )

    with _upstream_errors():
        response = _gemini().models.generate_content(
            model=model,
            contents=parts,
            config=genai_types.GenerateContentConfig(
                system_instruction=system,
                response_mime_type="application/json",
                # JSON Schema, not response_schema: the latter refuses enums of numbers (formality 1 to 5).
                response_json_schema=gemini_schema(output),
                thinking_config=thinking,
                max_output_tokens=MAX_TOKENS,
                http_options=_http(timeout),
            ),
        )

    finish = response.candidates[0].finish_reason if response.candidates else None
    if finish == genai_types.FinishReason.MAX_TOKENS:
        raise InvalidOutput
    if finish != genai_types.FinishReason.STOP:  # blocked by a safety filter, or no answer at all
        raise AiError(ErrorCode.LLM_FAILED, f"finish {finish.name if finish else None}")
    try:
        return output.model_validate_json(response.text or "")
    except ValidationError as error:
        raise InvalidOutput from error


def synthesize(text: str, lang: Lang) -> bytes:
    """One utterance in Gemini's voice, as a WAV file in memory; the other speech model when the first is busy
    (its rate or daily limit). The text is never logged."""
    models = [TTS_MODEL, *TTS_FALLBACK_MODELS]
    for model in models[:-1]:
        try:
            return _synthesize(model, text, lang)
        except AiError as error:
            if not _hand_over(error):
                raise
    return _synthesize(models[-1], text, lang)


def _synthesize(model: str, text: str, lang: Lang) -> bytes:
    started, outcome = time.monotonic(), "ok"
    try:
        with _upstream_errors():
            response = _gemini().models.generate_content(
                model=model,
                # The text alone: an instruction before it was read aloud too ("Ναι." took 3.9 s).
                contents=text,
                config=genai_types.GenerateContentConfig(
                    response_modalities=["AUDIO"],
                    speech_config=genai_types.SpeechConfig(
                        voice_config=genai_types.VoiceConfig(
                            prebuilt_voice_config=genai_types.PrebuiltVoiceConfig(voice_name=VOICE)
                        ),
                        language_code=LANGUAGE_CODES[lang],
                    ),
                    http_options=_http(TTS_TIMEOUT_S),
                ),
            )
        parts = response.candidates[0].content.parts if response.candidates and response.candidates[0].content else []
        audio = next((p.inline_data for p in parts or [] if p.inline_data and p.inline_data.data), None)
        if audio is None:
            raise AiError(ErrorCode.LLM_FAILED, "no audio")
        return as_wav(audio.data, audio.mime_type or "")
    except AiError as error:
        outcome = f"{error.code.value} {error.upstream}".rstrip()
        raise
    finally:
        log_model_call(model, outcome, (time.monotonic() - started) * 1000)


# Below this a 16 bit sample is silence; a little of it is kept around the speech so no sound is cut. [PROVISIONAL]
SILENCE_LEVEL = 500
KEEP_SILENCE_S = 0.05


def as_wav(data: bytes, mime_type: str) -> bytes:
    """Gemini's audio as a WAV file the browser plays: raw 16 bit PCM ("audio/L16;rate=24000") gets a header, and
    the silence around the speech is cut (a quarter of a second before every sentence, heard as a delay)."""
    if mime_type.startswith(("audio/wav", "audio/x-wav")) or data[:4] == b"RIFF":
        return data
    rate = next((int(v) for k, _, v in (p.strip().partition("=") for p in mime_type.split(";")) if k == "rate"), 24000)
    out = io.BytesIO()
    with wave.open(out, "wb") as file:
        file.setnchannels(1)
        file.setsampwidth(2)
        file.setframerate(rate)
        file.writeframes(trim_silence(data, rate))
    return out.getvalue()


def trim_silence(pcm: bytes, rate: int) -> bytes:
    """16 bit little-endian mono PCM without the silence before and after the speech; all of it if all is quiet."""
    samples = memoryview(pcm[: len(pcm) - len(pcm) % 2]).cast("h")
    loud = [i for i in range(len(samples)) if abs(samples[i]) > SILENCE_LEVEL]
    if not loud:
        return pcm
    keep = int(KEEP_SILENCE_S * rate)
    start, end = max(0, loud[0] - keep), min(len(samples), loud[-1] + keep)
    return samples[start:end].tobytes()


# `/api/health?ai=1`: one tiny call, cached so that the public endpoint can never cost more than a call a minute.
CHECK_TTL_S = 60.0
_checked: tuple[float, AiStatus] | None = None
# What a key looks like once a stray space is cut: anything else was pasted wrong (quotes, "NAME=", a hidden
# character from a chat or a document).
KEY_SHAPE = re.compile(r"[A-Za-z0-9_.-]{20,}")  # "AIza..." keys, and the newer "AQ." ones


def _key() -> str:
    # Credentials from the backend env only; a stray space or newline from pasting is cut.
    return (os.getenv("GEMINI_API_KEY") or "").strip()


def key_hint() -> str | None:
    """The key the backend really has, masked: its last 4 characters, as AI Studio lists keys, and its length,
    so the team can compare it with AI Studio. Never more of it."""
    key = _key()
    return f"...{key[-4:]}, {len(key)} characters" if key else None


def check_ai() -> AiStatus:
    """Whether Gemini answers, as a code. Spends a few tokens at most once a minute."""
    global _checked
    now = time.monotonic()
    if _checked is None or now - _checked[0] >= CHECK_TTL_S:
        key = _key()
        if not key:
            status = AiStatus.NO_KEY
        elif not KEY_SHAPE.fullmatch(key):
            status = AiStatus.MALFORMED_KEY
        else:
            status = _check_gemini()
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


def _check_gemini() -> AiStatus:
    try:
        _gemini().models.generate_content(
            model=MODEL,
            contents="ok",
            config=genai_types.GenerateContentConfig(max_output_tokens=1, http_options=_http(10.0)),
        )
    except genai_errors.APIError as error:
        # Google's reason ("API key not valid", billing) only picks the code; it is never logged.
        return _status(error.code, error.message or "")
    except httpx.TransportError:  # timeouts included
        return AiStatus.UNREACHABLE
    return AiStatus.OK
