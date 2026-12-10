"""Multimodal graph generator and time-dependent Dijkstra routing engine."""

from __future__ import annotations

import heapq
import itertools
import uuid
from dataclasses import dataclass, field

from app.core.enums import DataQuality, PreferencePriority, TransportMode
from app.modules.transit.models import haversine_m, sec_to_hhmm
from app.modules.transit.store import CityTransitCatalog

WALK_SPEED_MPS = 1.25
AUTO_SPEED_MPS = 6.2
CAB_SPEED_MPS = 6.8
BIKE_TAXI_SPEED_MPS = 7.2
ORIGIN_NODE = "__ORIGIN__"
DEST_NODE = "__DEST__"


@dataclass(slots=True)
class JourneyLegData:
    leg_index: int
    mode: TransportMode
    provider_code: str
    provider_name: str
    route_id: str | None
    trip_id: str | None
    from_stop_id: str | None
    to_stop_id: str | None
    from_name: str
    to_name: str
    departure_sec: int
    arrival_sec: int
    duration_sec: int
    distance_m: int
    fare_inr: float
    fare_is_estimated: bool
    data_quality: DataQuality
    coordinates: list[list[float]]
    instructions: str


@dataclass(slots=True)
class CandidateJourney:
    journey_id: str
    city_code: str
    origin_label: str
    dest_label: str
    origin_lat: float
    origin_lon: float
    dest_lat: float
    dest_lon: float
    departure_sec: int
    arrival_sec: int
    total_duration_sec: int
    total_walk_m: int
    estimated_fare_inr: float
    fare_data_quality: DataQuality
    transfer_count: int
    legs: list[JourneyLegData] = field(default_factory=list)
    data_quality: DataQuality = DataQuality.SCHEDULED
    rank_category: str = "recommended"
    newcomer_difficulty_index: float = 2.0
    difficulty_note: str = ""
    reliability_note: str = ""
    monte_carlo_on_time_pct: float | None = None
    simulated_on_time_pct: float | None = None
    probability_data_quality: DataQuality = DataQuality.SIMULATED
    crowding_level: str = "Unreported"
    recommendation_reason: str = ""
    backup_journey_id: str | None = None


PROVIDER_LABELS: dict[str, str] = {
    "pune_metro": "Pune Metro",
    "pmpml": "PMPML Bus",
    "indian_railways": "Indian Railways (Pune EMU)",
    "uber": "Uber Auto / Cab (Handoff)",
    "ola": "Ola (Handoff)",
    "rapido": "Rapido Bike / Auto (Handoff)",
    "walk": "Walk",
}


def estimate_road_fare(mode: TransportMode, distance_m: int) -> float:
    """Transparent Pune tariff-style estimate for first/last-mile or direct road legs."""
    km = max(0.5, distance_m / 1000.0)
    if mode == TransportMode.AUTO:
        return round(25.0 + max(0.0, km - 1.5) * 17.0, 0)
    if mode == TransportMode.CAB:
        return round(60.0 + max(0.0, km - 2.0) * 22.0, 0)
    if mode == TransportMode.BIKE_TAXI:
        return round(20.0 + max(0.0, km - 1.5) * 10.0, 0)
    return 0.0


def estimate_transit_fare(
    base_fare: float, per_km: float, distance_m: int, mode: TransportMode
) -> float:
    km = max(1.0, distance_m / 1000.0)
    raw = base_fare + max(0.0, km - 2.0) * per_km
    if mode == TransportMode.METRO:
        # Pune Metro published slab rounding to nearest 5 INR (10..35)
        return float(min(35.0, max(10.0, round(raw / 5.0) * 5.0)))
    if mode == TransportMode.RAIL:
        return float(min(30.0, max(5.0, round(raw / 5.0) * 5.0)))
    return float(max(10.0, round(raw / 5.0) * 5.0))


class MultimodalGraphRouter:
    """Time-dependent Dijkstra over Pune multimodal graph (transit + walk + road connectors)."""

    def __init__(self, catalog: CityTransitCatalog) -> None:
        self.catalog = catalog

    def _connector_modes(
        self,
        avoid_modes: set[TransportMode],
        accessible_only: bool,
        allow_paid_connectors: bool,
    ) -> list[TransportMode]:
        modes: list[TransportMode] = [TransportMode.WALK]
        if allow_paid_connectors:
            for m in (TransportMode.AUTO, TransportMode.BIKE_TAXI, TransportMode.CAB):
                if m in avoid_modes:
                    continue
                if accessible_only and m == TransportMode.BIKE_TAXI:
                    continue
                modes.append(m)
        return modes

    def _road_duration_sec(self, mode: TransportMode, distance_m: int) -> int:
        speed = {
            TransportMode.WALK: WALK_SPEED_MPS,
            TransportMode.AUTO: AUTO_SPEED_MPS,
            TransportMode.CAB: CAB_SPEED_MPS,
            TransportMode.BIKE_TAXI: BIKE_TAXI_SPEED_MPS,
        }.get(mode, WALK_SPEED_MPS)
        return max(120, round(distance_m / speed))

    def find_shortest_path(
        self,
        *,
        origin_label: str,
        origin_lat: float,
        origin_lon: float,
        dest_label: str,
        dest_lat: float,
        dest_lon: float,
        departure_sec: int,
        preference: PreferencePriority = PreferencePriority.RELIABLE,
        max_walk_m: int = 1200,
        accessible_only: bool = False,
        avoid_modes: set[TransportMode] | None = None,
        allow_paid_connectors: bool = True,
        allow_direct_road: bool = True,
        blocked_route_ids: set[str] | None = None,
    ) -> CandidateJourney | None:
        """Run time-dependent Dijkstra from origin coordinate to destination coordinate."""
        avoid = avoid_modes or set()
        blocked_routes = blocked_route_ids or set()
        stops = self.catalog.stops

        # Priority queue items: (cost, arrival_sec, walk_m, counter, node, last_route, legs_tuple)
        counter = 0
        pq: list[tuple[float, int, int, int, str, str | None, list[JourneyLegData]]] = []
        heapq.heappush(pq, (0.0, departure_sec, 0, counter, ORIGIN_NODE, None, []))

        # Best cost seen per (node, last_route_bucket) to preserve transfer states cleanly
        best_state: dict[tuple[str, str | None], tuple[float, int]] = {}

        direct_dist = haversine_m(origin_lat, origin_lon, dest_lat, dest_lon)
        connector_modes = self._connector_modes(
            avoid, accessible_only, allow_paid_connectors
        )

        # Nearest 5 stops to origin and destination
        origin_candidates = self.catalog.nearby_stops(
            origin_lat, origin_lon, radius_m=max(max_walk_m, 4500), limit=6
        )
        dest_candidates = {
            s.stop_id: d
            for s, d in self.catalog.nearby_stops(
                dest_lat, dest_lon, radius_m=max(max_walk_m, 4500), limit=6
            )
        }

        while pq:
            cost, cur_time, cur_walk, _, node, last_route, legs = heapq.heappop(pq)

            if node == DEST_NODE:
                if not legs:
                    return None
                return self._assemble_candidate(
                    origin_label=origin_label,
                    origin_lat=origin_lat,
                    origin_lon=origin_lon,
                    dest_label=dest_label,
                    dest_lat=dest_lat,
                    dest_lon=dest_lon,
                    legs=legs,
                )

            state_key = (node, last_route)
            if state_key in best_state:
                prev_cost, prev_time = best_state[state_key]
                if cost >= prev_cost and cur_time >= prev_time:
                    continue
            best_state[state_key] = (cost, cur_time)

            if len(legs) >= 5:
                continue

            if node == ORIGIN_NODE:
                # 1) Direct road options (auto/cab/bike_taxi or short walk)
                for mode in connector_modes:
                    if mode == TransportMode.WALK and direct_dist > max_walk_m:
                        continue
                    if mode != TransportMode.WALK and not allow_direct_road:
                        continue
                    dur = self._road_duration_sec(mode, direct_dist)
                    fare = estimate_road_fare(mode, direct_dist)
                    prov = (
                        "walk"
                        if mode == TransportMode.WALK
                        else ("rapido" if mode == TransportMode.BIKE_TAXI else "uber")
                    )
                    leg = JourneyLegData(
                        leg_index=0,
                        mode=mode,
                        provider_code=prov,
                        provider_name=PROVIDER_LABELS.get(prov, prov),
                        route_id=None,
                        trip_id=None,
                        from_stop_id=None,
                        to_stop_id=None,
                        from_name=origin_label,
                        to_name=dest_label,
                        departure_sec=cur_time,
                        arrival_sec=cur_time + dur,
                        duration_sec=dur,
                        distance_m=direct_dist,
                        fare_inr=fare,
                        fare_is_estimated=mode != TransportMode.WALK,
                        data_quality=DataQuality.ESTIMATED,
                        coordinates=[[origin_lat, origin_lon], [dest_lat, dest_lon]],
                        instructions=f"{mode.value.replace('_', ' ').title()} directly to {dest_label}.",
                    )
                    step_cost = self._edge_cost(
                        preference, dur, fare, is_transfer=False, walk_m=direct_dist if mode == TransportMode.WALK else 0
                    )
                    # Prefer public-transit-first unless user explicitly optimizes for fastest road trip
                    if (
                        mode in (TransportMode.CAB, TransportMode.AUTO, TransportMode.BIKE_TAXI)
                        and preference != PreferencePriority.FASTEST
                    ):
                        step_cost += 2500.0
                    counter += 1
                    heapq.heappush(
                        pq,
                        (
                            cost + step_cost,
                            cur_time + dur,
                            cur_walk + (direct_dist if mode == TransportMode.WALK else 0),
                            counter,
                            DEST_NODE,
                            None,
                            [leg],
                        ),
                    )

                # 2) First-mile connections to nearby transit stops
                for stop, dist in origin_candidates:
                    if accessible_only and not stop.is_accessible:
                        continue
                    for mode in connector_modes:
                        if mode == TransportMode.WALK and dist > max_walk_m:
                            continue
                        if mode != TransportMode.WALK and dist < 1000:
                            continue
                        dur = self._road_duration_sec(mode, dist)
                        fare = estimate_road_fare(mode, dist)
                        prov = (
                            "walk"
                            if mode == TransportMode.WALK
                            else ("rapido" if mode == TransportMode.BIKE_TAXI else "uber")
                        )
                        leg = JourneyLegData(
                            leg_index=0,
                            mode=mode,
                            provider_code=prov,
                            provider_name=PROVIDER_LABELS.get(prov, prov),
                            route_id=None,
                            trip_id=None,
                            from_stop_id=None,
                            to_stop_id=stop.stop_id,
                            from_name=origin_label,
                            to_name=stop.name,
                            departure_sec=cur_time,
                            arrival_sec=cur_time + dur,
                            duration_sec=dur,
                            distance_m=dist,
                            fare_inr=fare,
                            fare_is_estimated=mode != TransportMode.WALK,
                            data_quality=DataQuality.ESTIMATED,
                            coordinates=[
                                [origin_lat, origin_lon],
                                [stop.lat, stop.lon],
                            ],
                            instructions=f"{mode.value.replace('_', ' ').title()} to {stop.name}.",
                        )
                        step_cost = self._edge_cost(
                            preference,
                            dur,
                            fare,
                            is_transfer=False,
                            walk_m=dist if mode == TransportMode.WALK else 0,
                        )
                        counter += 1
                        heapq.heappush(
                            pq,
                            (
                                cost + step_cost,
                                cur_time + dur,
                                cur_walk + (dist if mode == TransportMode.WALK else 0),
                                counter,
                                stop.stop_id,
                                None,
                                [leg],
                            ),
                        )
                continue

            # Node is a Stop ID
            cur_stop = stops[node]

            # A) Last-mile egress from stop to destination
            if node in dest_candidates:
                egress_dist = dest_candidates[node]
                for mode in connector_modes:
                    if mode == TransportMode.WALK and egress_dist > max_walk_m:
                        continue
                    if mode != TransportMode.WALK and egress_dist < 1000:
                        continue
                    dur = self._road_duration_sec(mode, egress_dist)
                    fare = estimate_road_fare(mode, egress_dist)
                    prov = (
                        "walk"
                        if mode == TransportMode.WALK
                        else ("rapido" if mode == TransportMode.BIKE_TAXI else "uber")
                    )
                    leg = JourneyLegData(
                        leg_index=len(legs),
                        mode=mode,
                        provider_code=prov,
                        provider_name=PROVIDER_LABELS.get(prov, prov),
                        route_id=None,
                        trip_id=None,
                        from_stop_id=cur_stop.stop_id,
                        to_stop_id=None,
                        from_name=cur_stop.name,
                        to_name=dest_label,
                        departure_sec=cur_time,
                        arrival_sec=cur_time + dur,
                        duration_sec=dur,
                        distance_m=egress_dist,
                        fare_inr=fare,
                        fare_is_estimated=mode != TransportMode.WALK,
                        data_quality=DataQuality.ESTIMATED,
                        coordinates=[
                            [cur_stop.lat, cur_stop.lon],
                            [dest_lat, dest_lon],
                        ],
                        instructions=f"{mode.value.replace('_', ' ').title()} from {cur_stop.name} to {dest_label}.",
                    )
                    step_cost = self._edge_cost(
                        preference,
                        dur,
                        fare,
                        is_transfer=False,
                        walk_m=egress_dist if mode == TransportMode.WALK else 0,
                    )
                    counter += 1
                    heapq.heappush(
                        pq,
                        (
                            cost + step_cost,
                            cur_time + dur,
                            cur_walk + (egress_dist if mode == TransportMode.WALK else 0),
                            counter,
                            DEST_NODE,
                            None,
                            [*legs, leg],
                        ),
                    )

            # B) Scheduled transit departures from cur_stop
            for dep_st in self.catalog.stop_departures.get(node, []):
                if dep_st.route_id in blocked_routes:
                    continue
                route = self.catalog.routes[dep_st.route_id]
                if route.mode in avoid:
                    continue
                if accessible_only and not dep_st.is_accessible:
                    continue
                is_transfer = last_route is not None and last_route != dep_st.route_id
                buffer_sec = 180 if is_transfer else 60
                if dep_st.departure_sec < cur_time + buffer_sec:
                    continue
                if dep_st.departure_sec - cur_time > 5400:
                    continue

                trip_stops = self.catalog.trips[dep_st.trip_id]
                for target_st in trip_stops:
                    if target_st.stop_sequence <= dep_st.stop_sequence:
                        continue
                    target_stop = stops[target_st.stop_id]
                    if accessible_only and not target_stop.is_accessible:
                        continue
                    wait_sec = dep_st.departure_sec - cur_time
                    ride_sec = target_st.arrival_sec - dep_st.departure_sec
                    seg_coords = [
                        [stops[s.stop_id].lat, stops[s.stop_id].lon]
                        for s in trip_stops
                        if dep_st.stop_sequence <= s.stop_sequence <= target_st.stop_sequence
                    ]
                    dist_m = sum(
                        haversine_m(c1[0], c1[1], c2[0], c2[1])
                        for c1, c2 in itertools.pairwise(seg_coords)
                    )
                    fare = estimate_transit_fare(
                        route.base_fare_inr, route.fare_per_km_inr, dist_m, route.mode
                    )
                    leg = JourneyLegData(
                        leg_index=len(legs),
                        mode=route.mode,
                        provider_code=route.provider_code,
                        provider_name=f"{PROVIDER_LABELS.get(route.provider_code, route.provider_code)} ({route.short_name})",
                        route_id=route.route_id,
                        trip_id=dep_st.trip_id,
                        from_stop_id=cur_stop.stop_id,
                        to_stop_id=target_stop.stop_id,
                        from_name=cur_stop.name,
                        to_name=target_stop.name,
                        departure_sec=dep_st.departure_sec,
                        arrival_sec=target_st.arrival_sec,
                        duration_sec=ride_sec,
                        distance_m=dist_m,
                        fare_inr=fare,
                        fare_is_estimated=route.mode == TransportMode.BUS,
                        data_quality=route.data_quality,
                        coordinates=seg_coords,
                        instructions=f"Board {route.short_name} ({dep_st.headsign}) at {sec_to_hhmm(dep_st.departure_sec)} to {target_stop.name}.",
                    )
                    step_cost = self._edge_cost(
                        preference,
                        wait_sec + ride_sec,
                        fare,
                        is_transfer=is_transfer,
                        walk_m=0,
                    )
                    counter += 1
                    heapq.heappush(
                        pq,
                        (
                            cost + step_cost,
                            target_st.arrival_sec,
                            cur_walk,
                            counter,
                            target_stop.stop_id,
                            route.route_id,
                            [*legs, leg],
                        ),
                    )

            # C) Walking / Interchange links to nearby stops
            for link in self.catalog.walking_links.get(node, []):
                if accessible_only and not link.is_accessible:
                    continue
                if cur_walk + link.distance_m > max_walk_m + 600:
                    continue
                if legs and legs[-1].mode == TransportMode.WALK:
                    continue
                to_stop = stops[link.to_stop_id]
                inter = self.catalog.interchanges.get((node, link.to_stop_id))
                note = (
                    inter.signage_notes
                    if inter
                    else f"Walk {link.distance_m}m to {to_stop.name}."
                )
                leg = JourneyLegData(
                    leg_index=len(legs),
                    mode=TransportMode.WALK,
                    provider_code="walk",
                    provider_name="Walk Transfer",
                    route_id=None,
                    trip_id=None,
                    from_stop_id=cur_stop.stop_id,
                    to_stop_id=to_stop.stop_id,
                    from_name=cur_stop.name,
                    to_name=to_stop.name,
                    departure_sec=cur_time,
                    arrival_sec=cur_time + link.duration_sec,
                    duration_sec=link.duration_sec,
                    distance_m=link.distance_m,
                    fare_inr=0.0,
                    fare_is_estimated=False,
                    data_quality=DataQuality.ESTIMATED,
                    coordinates=[[cur_stop.lat, cur_stop.lon], [to_stop.lat, to_stop.lon]],
                    instructions=note,
                )
                step_cost = self._edge_cost(
                    preference,
                    link.duration_sec,
                    0.0,
                    is_transfer=True,
                    walk_m=link.distance_m,
                )
                counter += 1
                heapq.heappush(
                    pq,
                    (
                        cost + step_cost,
                        cur_time + link.duration_sec,
                        cur_walk + link.distance_m,
                        counter,
                        to_stop.stop_id,
                        last_route,
                        [*legs, leg],
                    ),
                )

        return None

    @staticmethod
    def _edge_cost(
        preference: PreferencePriority,
        duration_sec: int,
        fare_inr: float,
        *,
        is_transfer: bool,
        walk_m: int,
    ) -> float:
        transfer_penalty = 300.0 if is_transfer else 0.0
        if preference == PreferencePriority.CHEAPEST:
            return fare_inr * 120.0 + duration_sec * 0.6 + transfer_penalty * 0.5
        if preference == PreferencePriority.FASTEST:
            return float(duration_sec) + fare_inr * 5.0 + transfer_penalty * 0.7
        if preference == PreferencePriority.COMFORT:
            return duration_sec * 1.1 + walk_m * 1.6 + transfer_penalty * 2.2 + fare_inr * 10.0
        # RELIABLE default
        return duration_sec * 1.15 + fare_inr * 12.0 + transfer_penalty * 1.5 + walk_m * 0.4

    @staticmethod
    def _assemble_candidate(
        *,
        origin_label: str,
        origin_lat: float,
        origin_lon: float,
        dest_label: str,
        dest_lat: float,
        dest_lon: float,
        legs: list[JourneyLegData],
    ) -> CandidateJourney:
        for idx, leg in enumerate(legs):
            leg.leg_index = idx
        dep_sec = legs[0].departure_sec
        arr_sec = legs[-1].arrival_sec
        total_dur = max(60, arr_sec - dep_sec)
        total_walk = sum(l.distance_m for l in legs if l.mode == TransportMode.WALK)
        total_fare = round(sum(l.fare_inr for l in legs), 2)
        transit_legs = [
            l for l in legs if l.mode in (TransportMode.BUS, TransportMode.METRO, TransportMode.RAIL)
        ]
        transfers = max(0, len(transit_legs) - 1)
        has_estimated_fare = any(l.fare_is_estimated for l in legs)
        has_scheduled = any(l.data_quality == DataQuality.SCHEDULED for l in legs)
        return CandidateJourney(
            journey_id=str(uuid.uuid4()),
            city_code="pune",
            origin_label=origin_label,
            dest_label=dest_label,
            origin_lat=origin_lat,
            origin_lon=origin_lon,
            dest_lat=dest_lat,
            dest_lon=dest_lon,
            departure_sec=dep_sec,
            arrival_sec=arr_sec,
            total_duration_sec=total_dur,
            total_walk_m=total_walk,
            estimated_fare_inr=total_fare,
            fare_data_quality=(
                DataQuality.ESTIMATED if has_estimated_fare else DataQuality.SCHEDULED
            ),
            transfer_count=transfers,
            legs=legs,
            data_quality=(
                DataQuality.SCHEDULED if has_scheduled else DataQuality.ESTIMATED
            ),
        )
