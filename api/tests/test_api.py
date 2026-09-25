import logging

import pytest
from fastapi.testclient import TestClient

from main import create_app, load_fixtures
from models import MAX_IMAGE_B64_CHARS

SECRET = "SECRET_IMAGE_BYTES"


@pytest.fixture
def client() -> TestClient:
    return TestClient(create_app(mock=True, origins=["http://localhost:5173"]))


def test_fixtures_are_consistent():
    inventory, recommendation = load_fixtures()
    ids = {item.id for item in inventory.items}
    assert set(recommendation.outfit) <= ids
    # The demo case: two near-identical shirts, one stained, and the clean one is chosen.
    shirts = [item for item in inventory.items if item.category == "shirt"]
    assert len(shirts) == 2 and any(s.stain.present for s in shirts)
    stained = next(s.id for s in shirts if s.stain.present)
    assert stained not in recommendation.outfit


def test_health(client: TestClient):
    assert client.get("/api/health").json() == {"status": "ok", "mock": True}


def test_analyze_returns_fixture(client: TestClient):
    response = client.post("/api/analyze", json={"image_b64": SECRET, "lang": "el"})
    assert response.status_code == 200
    body = response.json()
    assert body["count"] == len(body["items"]) == 5
    assert "cleaning_tip" not in body["items"][1]  # None fields are left out


def test_recommend_returns_fixture(client: TestClient):
    inventory = client.post("/api/analyze", json={"image_b64": SECRET}).json()
    response = client.post("/api/recommend", json={"occasion": "βραδινή έξοδος", "inventory": inventory})
    assert response.status_code == 200
    assert response.json()["outfit"] == ["g2", "g3", "g5"]


def test_without_mock_answers_503():
    client = TestClient(create_app(mock=False, origins=[]))
    assert client.post("/api/analyze", json={"image_b64": SECRET}).status_code == 503


def test_rejects_oversized_image(client: TestClient):
    response = client.post("/api/analyze", json={"image_b64": "a" * (MAX_IMAGE_B64_CHARS + 1)})
    assert response.status_code == 422


def test_validation_error_does_not_echo_the_image(client: TestClient):
    response = client.post("/api/analyze", json={"image_b64": SECRET, "lang": "fr"})
    assert response.status_code == 422
    assert SECRET not in response.text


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
