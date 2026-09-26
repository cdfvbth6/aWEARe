import logging

import pytest
from fastapi.testclient import TestClient

import main
from main import MAX_BODY_BYTES, create_app
from models import (
    MAX_CLOSEUP_B64_CHARS,
    MAX_FRAMES,
    MAX_IMAGES_B64_CHARS,
    MAX_LIVE_IMAGE_B64_CHARS,
    RETRYABLE,
    STAIN_GRID,
    ErrorCode,
)
from tests.samples import load_fixtures

SECRET = "SECRET_IMAGE_BYTES"
SAMPLES = load_fixtures()


@pytest.fixture
def client(monkeypatch) -> TestClient:
    """The AI calls answer with the samples: these tests are about the HTTP layer around them."""
    monkeypatch.setattr(main, "analyze_frames", lambda request: SAMPLES.inventory)
    monkeypatch.setattr(main, "recommend_outfit", lambda request: SAMPLES.recommendation)
    monkeypatch.setattr(main, "read_care_label", lambda request: SAMPLES.care_label)
    monkeypatch.setattr(main, "look", lambda request: SAMPLES.live_view)
    monkeypatch.setattr(main, "locate_stain", lambda request: SAMPLES.stain_spot)
    return TestClient(create_app(origins=["http://localhost:5173"]))


def test_samples_are_consistent():
    fixtures = load_fixtures()
    inventory, recommendation, view = fixtures.inventory, fixtures.recommendation, fixtures.live_view
    spot, care = fixtures.stain_spot, fixtures.care
    assert set(recommendation.outfit) <= {item.id for item in inventory.items}
    # The demo case: two near-identical shirts, one stained, and the other one is chosen.
    shirts = [item for item in inventory.items if item.category == "shirt"]
    stained = [s.id for s in shirts if s.stain.level != "none"]
    assert len(shirts) == 2 and len(stained) == 1
    assert stained[0] not in recommendation.outfit
    assert view.garment_count == len(inventory.items) and view.frame_issues == []
    # The live sample is the inventory's garments in order, where they lie: numbers and zones match.
    assert [(g.category, g.zone) for g in view.garments] == [(i.category, i.zone) for i in inventory.items]
    assert spot.cell is not None and 1 <= spot.cell <= STAIN_GRID * STAIN_GRID
    assert [g.id for g in care.garments] == [item.id for item in inventory.items]


def test_health(client: TestClient):
    assert client.get("/api/health").json() == {"status": "ok", "commit": None, "ai": None, "key": None}


def test_health_with_ai_asks_the_provider(client: TestClient, monkeypatch):
    import main

    monkeypatch.setattr(main, "check_ai", lambda: "no_credits")
    monkeypatch.setattr(main, "key_hint", lambda: "...RQAA, 39 characters")
    body = client.get("/api/health?ai=1").json()
    assert (body["ai"], body["key"]) == ("no_credits", "...RQAA, 39 characters")


def test_health_names_the_deployed_commit(monkeypatch):
    monkeypatch.setenv("VERCEL_GIT_COMMIT_SHA", "ac894c9d0e1f")
    assert TestClient(create_app()).get("/api/health").json()["commit"] == "ac894c9"


def test_analyze_leaves_out_empty_fields(client: TestClient):
    response = client.post("/api/analyze", json={"images_b64": [SECRET], "lang": "el"})
    assert response.status_code == 200
    assert "cleaning_tip" not in response.json()["items"][1]  # None fields are left out



def test_oversized_body_is_bad_image_without_reading_it(client: TestClient):
    response = client.post(
        "/api/analyze",
        content=b"x",
        headers={"Content-Type": "application/json", "Content-Length": str(MAX_BODY_BYTES + 1)},
    )
    assert response.status_code == 413
    assert response.json() == {"code": "bad_image", "retryable": False}


@pytest.mark.parametrize(
    "frames",
    [
        [],
        [""],
        [SECRET] * (MAX_FRAMES + 1),
        ["a" * (MAX_IMAGES_B64_CHARS // 2 + 1)] * 2,  # each one fits, together they don't
    ],
    ids=["none", "empty", "too-many", "too-large-together"],
)
def test_frames_outside_the_limits_are_bad_image(client: TestClient, frames: list[str]):
    response = client.post("/api/analyze", json={"images_b64": frames})
    assert response.status_code == 422
    assert response.json() == {"code": "bad_image", "retryable": False}


def test_up_to_max_frames_are_accepted(client: TestClient):
    assert client.post("/api/analyze", json={"images_b64": [SECRET] * MAX_FRAMES}).status_code == 200


def test_other_validation_errors_are_bad_request_and_never_echo_input(client: TestClient):
    response = client.post("/api/analyze", json={"images_b64": [SECRET], "lang": "fr"})
    assert response.status_code == 422
    assert response.json() == {"code": "bad_request", "retryable": False}
    assert SECRET not in response.text


def test_unknown_route_is_typed(client: TestClient):
    assert client.get("/api/nope").json() == {"code": "bad_request", "retryable": False}


def test_crash_is_typed_internal_error():
    app = create_app(origins=[])

    @app.get("/api/boom")
    def boom():
        raise RuntimeError(SECRET)

    response = TestClient(app, raise_server_exceptions=False).get("/api/boom")
    assert response.status_code == 500
    assert response.json() == {"code": "internal", "retryable": True}
    assert SECRET not in response.text


def test_every_error_code_has_a_retry_decision():
    assert RETRYABLE <= set(ErrorCode)


def test_logs_never_contain_request_data(client: TestClient, caplog: pytest.LogCaptureFixture):
    with caplog.at_level(logging.DEBUG):
        client.post("/api/analyze", json={"images_b64": [SECRET]})
        client.post("/api/analyze", json={"images_b64": [SECRET], "lang": "fr"})
    assert "/api/analyze" in caplog.text
    assert SECRET not in caplog.text


def test_cors_allows_only_configured_origins(client: TestClient):
    def preflight(origin: str):
        return client.options(
            "/api/analyze",
            headers={"Origin": origin, "Access-Control-Request-Method": "POST"},
        )

    assert preflight("http://localhost:5173").headers.get("access-control-allow-origin") == "http://localhost:5173"
    assert "access-control-allow-origin" not in preflight("https://evil.example").headers



def test_care_label_rejects_missing_frames_as_bad_image(client: TestClient):
    response = client.post("/api/care-label", json={"images_b64": []})
    assert response.json() == {"code": "bad_image", "retryable": False}




def test_scan_frames_are_live_sized_and_share_the_size_limit(client: TestClient):
    ok = client.post("/api/analyze", json={"images_b64": [SECRET], "scan_images_b64": [SECRET, SECRET]})
    assert ok.status_code == 200
    too_big = client.post("/api/analyze", json={"images_b64": [SECRET], "scan_images_b64": ["a" * (MAX_LIVE_IMAGE_B64_CHARS + 1)]})
    assert too_big.json() == {"code": "bad_image", "retryable": False}
    too_many = client.post("/api/analyze", json={"images_b64": [SECRET], "scan_images_b64": [SECRET] * 3})
    assert too_many.json()["code"] == "bad_image"


def test_live_frame_over_the_limit_is_bad_image(client: TestClient):
    response = client.post("/api/live", json={"image_b64": "a" * (MAX_LIVE_IMAGE_B64_CHARS + 1)})
    assert response.status_code == 422
    assert response.json() == {"code": "bad_image", "retryable": False}




STAINED = SAMPLES.inventory.items[0].model_dump(mode="json", exclude_none=True)



def test_stain_close_up_over_the_limit_is_bad_image(client: TestClient):
    response = client.post("/api/stain", json={"image_b64": "a" * (MAX_CLOSEUP_B64_CHARS + 1), "garment": STAINED})
    assert response.json() == {"code": "bad_image", "retryable": False}


def test_stain_needs_the_garment(client: TestClient):
    response = client.post("/api/stain", json={"image_b64": SECRET})
    assert response.json() == {"code": "bad_request", "retryable": False}


def test_the_back_is_optional_and_both_sides_share_one_size_limit(client: TestClient):
    assert client.post("/api/analyze", json={"images_b64": [SECRET], "back_images_b64": [SECRET]}).status_code == 200
    half = "a" * (MAX_IMAGES_B64_CHARS // 2 + 1)  # each side fits, together they don't
    response = client.post("/api/analyze", json={"images_b64": [half], "back_images_b64": [half]})
    assert response.json() == {"code": "bad_image", "retryable": False}
    too_many = client.post("/api/analyze", json={"images_b64": [SECRET], "back_images_b64": [SECRET] * (MAX_FRAMES + 1)})
    assert too_many.json()["code"] == "bad_image"
