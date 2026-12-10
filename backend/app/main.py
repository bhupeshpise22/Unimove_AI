"""FastAPI application entrypoint for UniMove AI."""

from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api.v1.router import api_v1_router
from app.core.config import Settings, get_settings
from app.core.exceptions import register_exception_handlers
from app.core.logging import configure_logging
from app.modules.admin.router import router as admin_router


def create_app(settings_override: Settings | None = None) -> FastAPI:
    """Construct and configure the modular FastAPI application."""
    settings = settings_override or get_settings()
    configure_logging(settings.app_env)

    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description="UniMove AI — Intelligent Urban Mobility Platform API",
        docs_url="/docs",
        redoc_url="/redoc",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_origin_regex=settings.cors_origin_regex,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    register_exception_handlers(app)
    app.include_router(api_v1_router, prefix=settings.api_v1_prefix)
    app.include_router(admin_router)

    web_dist = Path(__file__).resolve().parents[3] / "web" / "dist"
    if web_dist.exists():
        app.mount(
            "/",
            StaticFiles(directory=str(web_dist), html=True),
            name="web-app",
        )

    return app


app = create_app()
