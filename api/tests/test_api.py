import logging

import pytest
from fastapi.testclient import TestClient

from main import MAX_BODY_BYTES, create_app, load_fixtures
from models import MAX_IMAGE_B64_CHARS, RETRYABLE, ErrorCode

SECRET = "SECRET_IMAGE_BYTES"


@pytest.fixture
def client() -> TestClient:
    return TestClient(create_app(mock=True, origins=["http://localhost:5173"]))


def test_fixtures_are_consistent():
    inventory, recommendation = load_fixtures()
    assert set(recommendation.outfit) <= {item.id for item in inventory.items}
    # The demo case: two near-identical shirts, one stained, and the other one is chosen.
    shirts = [item for item in inventory.items if item.category == "shirt"]
    stained = [s.id for s in shirts if s.stain.level != "none"]
    assert len(shirts) == 2 and len(stained) == 1
    assert stained[0] not in recommendation.outfit


def test_health(client: TestClient):
    assert client.get("/api/health").json() == {"status": "ok", "mock": True}


def test_analyze_returns_fixture_with_backend_ids(client: TestClient):
    response = client.post("/api/analyze", json={"image_b64": SECRET, "lang": "el"})
    assert response.status_code == 200
    body = response.json()
    fixture = load_fixtures()[0].model_dump(mode="json", exclude_none=True)
    assert body == fixture  # the fixture is already in canonical reading order
    assert "cleaning_tip" not in body["items"][1]  # None fields are left out


def test_recommend_returns_fixture(client: TestClient):
    inventory = client.post("/api/analyze", json={"image_b64": SECRET}).json()
    response = client.post("/api/recommend", json={"occasion": "βραδινή έξοδος", "inventory": inventory})
    assert response.status_code == 200
    assert response.json()["outfit"] == ["g2", "g4", "g5"]


def test_without_mock_answers_typed_503():
    client = TestClient(create_app(mock=False, origins=[]))
    response = client.post("/api/analyze", json={"image_b64": SECRET})
    assert response.status_code == 503
    assert response.json() == {"code": "upstream_unavailable", "retryable": True}


def test_oversized_body_is_bad_image_without_reading_it(client: TestClient):
    response = client.post(
        "/api/analyze",
        content=b"x",
        headers={"Content-Type": "application/json", "Content-Length": str(MAX_BODY_BYTES + 1)},
    )
    assert response.status_code == 413
    assert response.json() == {"code": "bad_image", "retryable": False}


def test_image_over_the_limit_is_bad_image(client: TestClient):
    response = client.post("/api/analyze", json={"image_b64": "a" * (MAX_IMAGE_B64_CHARS + 1)})
    assert response.status_code == 422
    assert response.json()["code"] == "bad_image"


def test_other_validation_errors_are_bad_request_and_never_echo_input(client: TestClient):
    response = client.post("/api/analyze", json={"image_b64": SECRET, "lang": "fr"})
    assert response.status_code == 422
    assert response.json() == {"code": "bad_request", "retryable": False}
    assert SECRET not in response.text


def test_unknown_route_is_typed(client: TestClient):
    assert client.get("/api/nope").json() == {"code": "bad_request", "retryable": False}


def test_crash_is_typed_internal_error():
    app = create_app(mock=True, origins=[])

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
        client.post("/api/analyze", json={"image_b64": SECRET})
        client.post("/api/analyze", json={"image_b64": SECRET, "lang": "fr"})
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
