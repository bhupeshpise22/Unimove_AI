"""Health check endpoint."""

import logging
from typing import Annotated

from fastapi import APIRouter, Depends

from app.core.config import Settings, get_settings
from app.schemas.common import HealthResponse

logger = logging.getLogger(__name__)

router = APIRouter(tags=["system"])


def _check_database(database_url: str | None) -> str:
    """Check database reachability without inventing connectivity."""
    if not database_url:
        return "not_configured"
    try:
        from sqlalchemy import create_engine, text
        from sqlalchemy.exc import SQLAlchemyError
    except ImportError:
        return "not_configured"

    engine = create_engine(database_url, pool_pre_ping=True)
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return "connected"
    except SQLAlchemyError as exc:
        logger.warning("Database health check failed: %s", exc)
        return "unavailable"
    finally:
        engine.dispose()


@router.get("/health", response_model=HealthResponse, summary="Service health check")
def health_check(
    settings: Annotated[Settings, Depends(get_settings)],
) -> HealthResponse:
    """Report service health and honest database connectivity status."""
    db_status = _check_database(settings.database_url)
    service_status = "degraded" if db_status == "unavailable" else "ok"
    return HealthResponse(
        status=service_status,
        service=settings.app_name,
        version=settings.app_version,
        environment=settings.app_env,
        default_city_code=settings.default_city_code,
        database=db_status,  # type: ignore[arg-type]
    )
