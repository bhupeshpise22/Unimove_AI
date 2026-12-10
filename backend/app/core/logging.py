"""Logging configuration for UniMove AI."""

import logging


def configure_logging(app_env: str) -> None:
    """Configure root logging level and format once at startup."""
    level = logging.DEBUG if app_env == "development" else logging.INFO
    logging.basicConfig(
        level=level,
        format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
    )
