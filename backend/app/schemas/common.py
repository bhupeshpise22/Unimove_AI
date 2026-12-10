"""Shared Pydantic response schemas and provenance helpers."""

from typing import Any, Literal

from pydantic import BaseModel, Field

from app.core.enums import DataQuality


class ErrorDetail(BaseModel):
    """Structured error body matching API_CONTRACTS.md."""

    code: str
    message: str
    details: dict[str, Any] = Field(default_factory=dict)


class ErrorResponse(BaseModel):
    """Top-level error envelope."""

    error: ErrorDetail


class HealthResponse(BaseModel):
    """Service liveness and dependency readiness response."""

    status: Literal["ok", "degraded"]
    service: str
    version: str
    environment: str
    default_city_code: str
    database: Literal["connected", "not_configured", "unavailable"]


class ProvenanceMixin(BaseModel):
    """Mixin enforcing explicit data provenance on transport payloads."""

    data_quality: DataQuality
