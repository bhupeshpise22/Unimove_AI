"""Unit tests for Phase 1 health endpoint and error envelope."""

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.core.exceptions import UniMoveError
from app.main import create_app


def test_health_reports_not_configured_when_db_url_absent() -> None:
    app = create_app(Settings(app_env="test", database_url=None))
    client = TestClient(app)

    response = client.get("/api/v1/health")

    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["service"] == "UniMove AI"
    assert payload["default_city_code"] == "pune"
    assert payload["database"] == "not_configured"


def test_unimove_error_uses_standard_envelope() -> None:
    app = create_app(Settings(app_env="test", database_url=None))

    @app.get("/api/v1/_test-error")
    def raise_test_error() -> None:
        raise UniMoveError(
            code="TEST_ERROR",
            message="Simulated domain error.",
            status_code=400,
            details={"field": "origin"},
        )

    client = TestClient(app)
    response = client.get("/api/v1/_test-error")

    assert response.status_code == 400
    assert response.json() == {
        "error": {
            "code": "TEST_ERROR",
            "message": "Simulated domain error.",
            "details": {"field": "origin"},
        }
    }
