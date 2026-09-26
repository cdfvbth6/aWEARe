"""The app's voice (/api/speak) with a fake Gemini: no network, no key."""

import io
import logging
import struct
import wave

import pytest
from fastapi.testclient import TestClient

from ai import llm
from ai.llm import AiError
from main import create_app
from models import MAX_SPEAK_CHARS, ErrorCode

RATE = 24000
# A quarter of a second of silence, a tone, and silence again: raw 16 bit PCM, as the speech model sends it.
PCM = struct.pack(f"<{RATE}h", *([0] * 6000 + [3000, -3000] * 6000 + [0] * 6000))


class FakeSpeech:
    """Stands in for genai's client.models: records the call, answers with audio or raises."""

    def __init__(self, data: bytes = PCM, mime_type: str = f"audio/L16;codec=pcm;rate={RATE}", error=None):
        self.data, self.mime_type, self.error, self.sent = data, mime_type, error, {}

    def generate_content(self, **kwargs):
        self.sent.update(kwargs)
        if self.error:
            raise self.error
        blob = type("Blob", (), {"data": self.data, "mime_type": self.mime_type})()
        part = type("Part", (), {"inline_data": blob if self.data else None})()
        content = type("Content", (), {"parts": [part]})()
        return type("Response", (), {"candidates": [type("Candidate", (), {"content": content})()]})()


@pytest.fixture
def speech(monkeypatch) -> FakeSpeech:
    fake = FakeSpeech()
    monkeypatch.setattr(llm, "_gemini_client", type("Client", (), {"models": fake})())
    return fake


def frames(wav: bytes) -> tuple[int, int]:
    with wave.open(io.BytesIO(wav)) as file:
        return file.getnframes(), file.getframerate()


def test_the_text_alone_goes_to_the_speech_model_with_the_voice_and_the_language(speech):
    wav = llm.synthesize("Για πού ντύνεσαι σήμερα;", "el")
    assert speech.sent["model"] == llm.TTS_MODEL
    assert speech.sent["contents"] == "Για πού ντύνεσαι σήμερα;"  # an instruction before it was read aloud too
    config = speech.sent["config"]
    assert config.response_modalities == ["AUDIO"]
    assert config.speech_config.voice_config.prebuilt_voice_config.voice_name == llm.VOICE
    assert config.speech_config.language_code == "el-GR"
    assert wav[:4] == b"RIFF"


def test_the_silence_around_the_speech_is_cut(speech):
    count, rate = frames(llm.synthesize("Ναι.", "el"))
    kept = int(llm.KEEP_SILENCE_S * RATE)
    assert rate == RATE
    assert count == 12000 + 2 * kept - 1  # the tone, plus a little silence on each side


def test_a_wav_from_the_model_is_passed_on_as_it_is():
    wav = b"RIFF" + b"\0" * 40
    assert llm.as_wav(wav, "audio/wav") == wav


@pytest.mark.parametrize(
    ("fake", "code"),
    [
        (FakeSpeech(data=b""), ErrorCode.LLM_FAILED),  # an answer with no audio in it
        (FakeSpeech(error="429"), ErrorCode.UPSTREAM_UNAVAILABLE),
        (FakeSpeech(error="400"), ErrorCode.LLM_FAILED),
    ],
)
def test_failures_are_our_codes(monkeypatch, fake, code):
    from google.genai import errors

    if isinstance(fake.error, str):
        fake.error = errors.APIError(int(fake.error), {"error": {"message": "x"}})
    monkeypatch.setattr(llm, "_gemini_client", type("Client", (), {"models": fake})())
    with pytest.raises(AiError) as caught:
        llm.synthesize("Ναι.", "el")
    assert caught.value.code == code


def test_the_route_answers_audio_and_never_logs_the_text(speech, caplog):
    client = TestClient(create_app(origins=[]))
    with caplog.at_level(logging.DEBUG):
        response = client.post("/api/speak", json={"text": "Έχεις λεκέ στο μανίκι.", "lang": "el"})
    assert response.status_code == 200
    assert response.headers["content-type"] == "audio/wav"
    assert response.content[:4] == b"RIFF"
    assert "λεκέ" not in caplog.text and "/api/speak" in caplog.text


def test_empty_or_long_texts_are_refused(speech):
    client = TestClient(create_app(origins=[]))
    for text in ("", "α" * (MAX_SPEAK_CHARS + 1)):
        assert client.post("/api/speak", json={"text": text}).json() == {"code": "bad_request", "retryable": False}


def test_a_busy_speech_model_hands_over_to_the_other(monkeypatch):
    from google.genai import errors

    calls = []

    class Busy(FakeSpeech):
        def generate_content(self, **kwargs):
            calls.append(kwargs["model"])
            if kwargs["model"] == llm.TTS_MODEL:
                raise errors.APIError(429, {"error": {"message": "quota"}})
            return super().generate_content(**kwargs)

    monkeypatch.setattr(llm, "_gemini_client", type("Client", (), {"models": Busy()})())
    assert llm.synthesize("Ναι.", "el")[:4] == b"RIFF"
    assert calls == [llm.TTS_MODEL, llm.TTS_FALLBACK_MODELS[0]]

