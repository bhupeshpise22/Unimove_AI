"""GTFS/CSV-backed in-memory transit catalog for multi-city datasets (Pune pilot)."""

from __future__ import annotations

import csv
import itertools
import json
from collections import defaultdict
from pathlib import Path

from app.core.enums import DataQuality, TransportMode
from app.modules.transit.models import (
    CityInfo,
    DatasetQualityReport,
    Disruption,
    Interchange,
    Route,
    Stop,
    StopTime,
    WalkingLink,
    haversine_m,
    hhmmss_to_sec,
)

DEFAULT_DATA_DIR = Path(__file__).resolve().parents[3] / "data"
WALK_SPEED_MPS = 1.25  # 4.5 km/h conservative urban walk speed
MAX_AUTO_WALK_M = 900


class CityTransitCatalog:
    """In-memory transit dataset and spatial lookup index for one city."""

    def __init__(self, city: CityInfo) -> None:
        self.city = city
        self.stops: dict[str, Stop] = {}
        self.routes: dict[str, Route] = {}
        self.trips: dict[str, list[StopTime]] = defaultdict(list)
        self.stop_departures: dict[str, list[StopTime]] = defaultdict(list)
        self.walking_links: dict[str, list[WalkingLink]] = defaultdict(list)
        self.interchanges: dict[tuple[str, str], Interchange] = {}
        self.disruptions: list[Disruption] = []
        self.validation_errors: list[str] = []

    def quality_report(self) -> DatasetQualityReport:
        accessible = sum(1 for s in self.stops.values() if s.is_accessible)
        ratio = round(accessible / len(self.stops), 3) if self.stops else 0.0
        walk_count = sum(len(links) for links in self.walking_links.values())
        st_count = sum(len(sts) for sts in self.trips.values())
        return DatasetQualityReport(
            city_code=self.city.code,
            dataset_version=self.city.dataset_version,
            stop_count=len(self.stops),
            route_count=len(self.routes),
            trip_count=len(self.trips),
            stop_time_count=st_count,
            walking_link_count=walk_count,
            interchange_count=len(self.interchanges),
            accessible_stop_ratio=ratio,
            validation_errors=list(self.validation_errors),
            data_quality=self.city.data_quality,
        )

    def nearby_stops(
        self, lat: float, lon: float, radius_m: int = 1500, limit: int = 12
    ) -> list[tuple[Stop, int]]:
        results: list[tuple[Stop, int]] = []
        for stop in self.stops.values():
            dist = haversine_m(lat, lon, stop.lat, stop.lon)
            if dist <= radius_m:
                results.append((stop, dist))
        results.sort(key=lambda item: item[1])
        return results[:limit]


class TransitRegistry:
    """Multi-city transit catalog loader and registry."""

    def __init__(self, data_dir: Path | None = None) -> None:
        self.data_dir = data_dir or DEFAULT_DATA_DIR
        self.cities: dict[str, CityTransitCatalog] = {}
        self.load_all_cities()

    def load_all_cities(self) -> None:
        self.cities.clear()
        if not self.data_dir.exists():
            return
        for city_dir in sorted(self.data_dir.iterdir()):
            manifest_path = city_dir / "manifest.json"
            if city_dir.is_dir() and manifest_path.exists():
                catalog = self.load_city_from_dir(city_dir)
                self.cities[catalog.city.code] = catalog

    def load_city_from_dir(self, city_dir: Path) -> CityTransitCatalog:
        manifest = json.loads((city_dir / "manifest.json").read_text(encoding="utf-8"))
        city = CityInfo(
            code=manifest["city_code"],
            name=manifest["city_name"],
            country_code=manifest["country_code"],
            timezone=manifest["timezone"],
            center_lat=float(manifest["center"]["lat"]),
            center_lon=float(manifest["center"]["lon"]),
            dataset_version=manifest.get("dataset_version", "1.0"),
            data_quality=DataQuality(manifest.get("data_quality", "scheduled")),
        )
        catalog = CityTransitCatalog(city)
        self._load_stops(city_dir / "stops.csv", catalog)
        self._load_routes(city_dir / "routes.csv", catalog)
        self._load_stop_times(city_dir / "stop_times.csv", catalog)
        self._load_interchanges(city_dir / "interchanges.csv", catalog)
        self._load_disruptions(city_dir / "disruptions.csv", catalog)
        self._build_walking_links(catalog)
        return catalog

    @staticmethod
    def _load_stops(path: Path, catalog: CityTransitCatalog) -> None:
        if not path.exists():
            catalog.validation_errors.append("Missing stops.csv")
            return
        with path.open(encoding="utf-8", newline="") as fh:
            for idx, row in enumerate(csv.DictReader(fh), start=2):
                lat = float(row["lat"])
                lon = float(row["lon"])
                if not (-90 <= lat <= 90 and -180 <= lon <= 180):
                    catalog.validation_errors.append(
                        f"stops.csv row {idx}: invalid coordinates"
                    )
                    continue
                amenities = [
                    a.strip() for a in row.get("amenities", "").split(",") if a.strip()
                ]
                stop = Stop(
                    stop_id=row["stop_id"].strip(),
                    city_code=catalog.city.code,
                    provider_code=row["provider_code"].strip(),
                    name=row["name"].strip(),
                    stop_type=row["stop_type"].strip(),
                    lat=lat,
                    lon=lon,
                    is_accessible=row["is_accessible"].strip().lower() == "true",
                    amenities=amenities,
                    data_quality=catalog.city.data_quality,
                )
                catalog.stops[stop.stop_id] = stop

    @staticmethod
    def _load_routes(path: Path, catalog: CityTransitCatalog) -> None:
        if not path.exists():
            catalog.validation_errors.append("Missing routes.csv")
            return
        with path.open(encoding="utf-8", newline="") as fh:
            for row in csv.DictReader(fh):
                route = Route(
                    route_id=row["route_id"].strip(),
                    city_code=catalog.city.code,
                    provider_code=row["provider_code"].strip(),
                    short_name=row["short_name"].strip(),
                    long_name=row["long_name"].strip(),
                    mode=TransportMode(row["mode"].strip()),
                    base_fare_inr=float(row["base_fare_inr"]),
                    fare_per_km_inr=float(row["fare_per_km_inr"]),
                    data_quality=catalog.city.data_quality,
                )
                catalog.routes[route.route_id] = route

    @staticmethod
    def _load_stop_times(path: Path, catalog: CityTransitCatalog) -> None:
        if not path.exists():
            catalog.validation_errors.append("Missing stop_times.csv")
            return
        with path.open(encoding="utf-8", newline="") as fh:
            for idx, row in enumerate(csv.DictReader(fh), start=2):
                route_id = row["route_id"].strip()
                stop_id = row["stop_id"].strip()
                if route_id not in catalog.routes:
                    catalog.validation_errors.append(
                        f"stop_times.csv row {idx}: unknown route_id {route_id}"
                    )
                    continue
                if stop_id not in catalog.stops:
                    catalog.validation_errors.append(
                        f"stop_times.csv row {idx}: unknown stop_id {stop_id}"
                    )
                    continue
                st = StopTime(
                    trip_id=row["trip_id"].strip(),
                    route_id=route_id,
                    headsign=row["headsign"].strip(),
                    is_accessible=row["is_accessible"].strip().lower() == "true",
                    stop_sequence=int(row["stop_sequence"]),
                    stop_id=stop_id,
                    arrival_sec=hhmmss_to_sec(row["arrival_time"]),
                    departure_sec=hhmmss_to_sec(row["departure_time"]),
                )
                catalog.trips[st.trip_id].append(st)
                catalog.stop_departures[stop_id].append(st)

        for trip_id, seq_list in catalog.trips.items():
            seq_list.sort(key=lambda item: item.stop_sequence)
            for prev, curr in itertools.pairwise(seq_list):
                if curr.arrival_sec < prev.departure_sec:
                    catalog.validation_errors.append(
                        f"Trip {trip_id} has non-monotonic times at seq {curr.stop_sequence}"
                    )
        for stop_id in catalog.stop_departures:
            catalog.stop_departures[stop_id].sort(key=lambda item: item.departure_sec)

    @staticmethod
    def _load_interchanges(path: Path, catalog: CityTransitCatalog) -> None:
        if not path.exists():
            return
        with path.open(encoding="utf-8", newline="") as fh:
            for idx, row in enumerate(csv.DictReader(fh), start=2):
                from_id = row["from_stop_id"].strip()
                to_id = row["to_stop_id"].strip()
                if from_id not in catalog.stops or to_id not in catalog.stops:
                    catalog.validation_errors.append(
                        f"interchanges.csv row {idx}: unknown stop reference"
                    )
                    continue
                inter = Interchange(
                    from_stop_id=from_id,
                    to_stop_id=to_id,
                    min_transfer_sec=int(row["min_transfer_sec"]),
                    recommended_transfer_sec=int(row["recommended_transfer_sec"]),
                    transfer_difficulty=int(row["transfer_difficulty"]),
                    is_covered=row["is_covered"].strip().lower() == "true",
                    is_accessible=row["is_accessible"].strip().lower() == "true",
                    signage_notes=row["signage_notes"].strip(),
                )
                catalog.interchanges[(from_id, to_id)] = inter

    @staticmethod
    def _load_disruptions(path: Path, catalog: CityTransitCatalog) -> None:
        if not path.exists():
            return
        with path.open(encoding="utf-8", newline="") as fh:
            for row in csv.DictReader(fh):
                catalog.disruptions.append(
                    Disruption(
                        disruption_id=row["disruption_id"].strip(),
                        city_code=catalog.city.code,
                        provider_code=row["provider_code"].strip(),
                        route_id=row["route_id"].strip() or None,
                        stop_id=row["stop_id"].strip() or None,
                        severity=row["severity"].strip(),
                        title=row["title"].strip(),
                        description=row["description"].strip(),
                        data_quality=DataQuality(row["data_quality"].strip()),
                        is_active=True,
                    )
                )

    @staticmethod
    def _build_walking_links(catalog: CityTransitCatalog) -> None:
        stops = list(catalog.stops.values())
        seen_pairs: set[tuple[str, str]] = set()

        for (from_id, to_id), inter in catalog.interchanges.items():
            s1, s2 = catalog.stops[from_id], catalog.stops[to_id]
            dist = max(40, haversine_m(s1.lat, s1.lon, s2.lat, s2.lon))
            dur = max(inter.min_transfer_sec, round(dist / WALK_SPEED_MPS))
            catalog.walking_links[from_id].append(
                WalkingLink(
                    from_stop_id=from_id,
                    to_stop_id=to_id,
                    distance_m=dist,
                    duration_sec=dur,
                    is_accessible=inter.is_accessible,
                    source="curated_interchange",
                )
            )
            seen_pairs.add((from_id, to_id))

        for s1 in stops:
            for s2 in stops:
                if s1.stop_id == s2.stop_id or (s1.stop_id, s2.stop_id) in seen_pairs:
                    continue
                dist = haversine_m(s1.lat, s1.lon, s2.lat, s2.lon)
                if dist <= MAX_AUTO_WALK_M:
                    dur = max(60, round(dist / WALK_SPEED_MPS))
                    catalog.walking_links[s1.stop_id].append(
                        WalkingLink(
                            from_stop_id=s1.stop_id,
                            to_stop_id=s2.stop_id,
                            distance_m=dist,
                            duration_sec=dur,
                            is_accessible=s1.is_accessible and s2.is_accessible,
                            source="haversine_computed",
                        )
                    )

    def get_city(self, city_code: str) -> CityTransitCatalog | None:
        return self.cities.get(city_code.lower())


_registry: TransitRegistry | None = None


def get_transit_registry() -> TransitRegistry:
    """Singleton accessor for loaded multi-city transit catalogs."""
    global _registry
    if _registry is None:
        _registry = TransitRegistry()
    return _registry
