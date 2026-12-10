"""Shared domain enumerations across UniMove AI backend."""

from enum import StrEnum


class DataQuality(StrEnum):
    """Provenance tag distinguishing real, estimated, simulated, and unavailable data."""

    SCHEDULED = "scheduled"
    OBSERVED = "observed"
    ESTIMATED = "estimated"
    SIMULATED = "simulated"
    UNAVAILABLE = "unavailable"


class TransportMode(StrEnum):
    """Supported multimodal transport modes."""

    WALK = "walk"
    BUS = "bus"
    METRO = "metro"
    RAIL = "rail"
    AUTO = "auto"
    CAB = "cab"
    BIKE_TAXI = "bike_taxi"


class PreferencePriority(StrEnum):
    """User journey optimization priorities."""

    RELIABLE = "reliable"
    FASTEST = "fastest"
    CHEAPEST = "cheapest"
    COMFORT = "comfort"


class JourneyState(StrEnum):
    """Active journey lifecycle state machine values."""

    PLANNED = "planned"
    WALKING = "walking"
    WAITING = "waiting"
    ONBOARD = "onboard"
    TRANSFERRING = "transferring"
    DISRUPTED = "disrupted"
    REPLANNING = "replanning"
    COMPLETED = "completed"
    PAUSED = "paused"
    CANCELLED = "cancelled"
