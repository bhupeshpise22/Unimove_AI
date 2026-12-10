"""Unit tests for core enums and settings parsing."""

from app.core.config import Settings
from app.core.enums import DataQuality, JourneyState, PreferencePriority, TransportMode


def test_data_quality_distinguishes_provenance() -> None:
    assert {item.value for item in DataQuality} == {
        "scheduled",
        "observed",
        "estimated",
        "simulated",
        "unavailable",
    }


def test_journey_state_machine_contains_all_required_states() -> None:
    assert {state.value for state in JourneyState} == {
        "planned",
        "walking",
        "waiting",
        "onboard",
        "transferring",
        "disrupted",
        "replanning",
        "completed",
        "paused",
        "cancelled",
    }


def test_transport_modes_and_priorities() -> None:
    assert TransportMode.METRO.value == "metro"
    assert PreferencePriority.RELIABLE.value == "reliable"


def test_settings_normalizes_blank_database_url_and_cors() -> None:
    settings = Settings(
        database_url="   ",
        cors_origins="http://localhost:3000, http://127.0.0.1:8080",
    )
    assert settings.database_url is None
    assert settings.cors_origins == [
        "http://localhost:3000",
        "http://127.0.0.1:8080",
    ]
