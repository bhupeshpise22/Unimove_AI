"""Transit domain models and geo/time helpers."""

from __future__ import annotations

import math
from dataclasses import dataclass, field

from app.core.enums import DataQuality, TransportMode


def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> int:
    """Compute great-circle distance in meters between two WGS-84 coordinates."""
    r = 6_371_000.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = (
        math.sin(dphi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
    )
    return round(2.0 * r * math.atan2(math.sqrt(a), math.sqrt(1.0 - a)))


def hhmmss_to_sec(value: str) -> int:
    """Convert HH:MM:SS timetable string into seconds since service midnight."""
    parts = [int(p) for p in value.strip().split(":")]
    if len(parts) == 2:
        return parts[0] * 3600 + parts[1] * 60
    return parts[0] * 3600 + parts[1] * 60 + parts[2]


def sec_to_hhmm(seconds: int) -> str:
    """Format seconds since midnight as 24h HH:MM."""
    total_mins = (seconds // 60) % (24 * 60)
    hours, mins = divmod(total_mins, 60)
    return f"{hours:02d}:{mins:02d}"


@dataclass(slots=True)
class CityInfo:
    code: str
    name: str
    country_code: str
    timezone: str
    center_lat: float
    center_lon: float
    dataset_version: str
    data_quality: DataQuality = DataQuality.SCHEDULED


@dataclass(slots=True)
class Stop:
    stop_id: str
    city_code: str
    provider_code: str
    name: str
    stop_type: str
    lat: float
    lon: float
    is_accessible: bool
    amenities: list[str] = field(default_factory=list)
    data_quality: DataQuality = DataQuality.SCHEDULED


@dataclass(slots=True)
class Route:
    route_id: str
    city_code: str
    provider_code: str
    short_name: str
    long_name: str
    mode: TransportMode
    base_fare_inr: float
    fare_per_km_inr: float
    data_quality: DataQuality = DataQuality.SCHEDULED


@dataclass(slots=True)
class StopTime:
    trip_id: str
    route_id: str
    headsign: str
    is_accessible: bool
    stop_sequence: int
    stop_id: str
    arrival_sec: int
    departure_sec: int


@dataclass(slots=True)
class WalkingLink:
    from_stop_id: str
    to_stop_id: str
    distance_m: int
    duration_sec: int
    is_accessible: bool = True
    source: str = "computed"


@dataclass(slots=True)
class Interchange:
    from_stop_id: str
    to_stop_id: str
    min_transfer_sec: int
    recommended_transfer_sec: int
    transfer_difficulty: int
    is_covered: bool
    is_accessible: bool
    signage_notes: str


@dataclass(slots=True)
class Disruption:
    disruption_id: str
    city_code: str
    provider_code: str
    route_id: str | None
    stop_id: str | None
    severity: str
    title: str
    description: str
    data_quality: DataQuality
    is_active: bool = True


@dataclass(slots=True)
class DatasetQualityReport:
    city_code: str
    dataset_version: str
    stop_count: int
    route_count: int
    trip_count: int
    stop_time_count: int
    walking_link_count: int
    interchange_count: int
    accessible_stop_ratio: float
    validation_errors: list[str]
    data_quality: DataQuality
