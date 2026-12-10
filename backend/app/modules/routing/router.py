"""Journey planning, Smart Leave-By Calculator, and precomputed Plan A/B/C endpoints."""

from __future__ import annotations

import uuid
from typing import Literal

from fastapi import APIRouter, status
from pydantic import BaseModel, Field

from app.core.enums import PreferencePriority, TransportMode
from app.core.exceptions import UniMoveError
from app.core.state import get_app_store
from app.modules.intelligence.engine import (
    build_precomputed_plans,
    rank_and_enrich_journeys,
    smart_leave_by_calculator,
)
from app.modules.routing.engine import (
    CandidateJourney,
    MultimodalGraphRouter,
    estimate_road_fare,
)
from app.modules.transit.models import haversine_m, hhmmss_to_sec, sec_to_hhmm
from app.modules.transit.store import get_transit_registry

router = APIRouter(tags=["planning"])


class GeoPointInput(BaseModel):
    label: str = Field(min_length=1, max_length=200)
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)


class JourneyPlanRequest(BaseModel):
    city_code: str = Field(default="pune", min_length=2, max_length=32)
    origin: GeoPointInput
    destination: GeoPointInput
    time_mode: Literal["depart_now", "depart_later", "arrive_by"] = "arrive_by"
    target_time_hhmm: str = Field(default="09:30", pattern=r"^\d{2}:\d{2}$")
    budget_inr: float | None = Field(default=None, ge=0, le=5000)
    preference: PreferencePriority = PreferencePriority.RELIABLE
    accessible_only: bool = False
    max_walk_m: int = Field(default=1200, ge=200, le=5000)
    avoid_modes: list[TransportMode] = Field(default_factory=list)
    desired_probability_pct: int = Field(default=90, ge=50, le=99)


class LeaveByRequest(BaseModel):
    city_code: str = Field(default="pune")
    origin: GeoPointInput
    destination: GeoPointInput
    required_arrival_hhmm: str = Field(default="09:30", pattern=r"^\d{2}:\d{2}$")
    desired_probability_pct: Literal[80, 90, 95, 99] = 90
    preference: PreferencePriority = PreferencePriority.RELIABLE
    max_walk_m: int = Field(default=1200, ge=200, le=5000)


def _crowding_for_journey(journey: CandidateJourney) -> str:
    store = get_app_store()
    route_ids = {l.route_id for l in journey.legs if l.route_id}
    crowd_reports = [
        r
        for r in store.reports
        if r.category == "crowding" and r.route_id in route_ids and r.crowding_level
    ]
    if crowd_reports:
        return crowd_reports[-1].crowding_level or "Moderate"
    return "No recent report"


def serialize_journey(journey: CandidateJourney) -> dict:
    direct_dist = haversine_m(
        journey.origin_lat, journey.origin_lon, journey.dest_lat, journey.dest_lon
    )
    direct_cab_fare = estimate_road_fare(TransportMode.CAB, direct_dist)
    savings_per_trip = max(0.0, round(direct_cab_fare - journey.estimated_fare_inr, 0))
    return {
        "journey_id": journey.journey_id,
        "city_code": journey.city_code,
        "origin_label": journey.origin_label,
        "dest_label": journey.dest_label,
        "rank_category": journey.rank_category,
        "departure_time": sec_to_hhmm(journey.departure_sec),
        "arrival_time": sec_to_hhmm(journey.arrival_sec),
        "total_duration_min": max(1, round(journey.total_duration_sec / 60)),
        "total_walk_m": journey.total_walk_m,
        "estimated_fare_inr": journey.estimated_fare_inr,
        "fare_data_quality": journey.fare_data_quality,
        "savings_vs_cab_inr": savings_per_trip,
        "monthly_savings_22_days_inr": round(savings_per_trip * 22, 0),
        "transfer_count": journey.transfer_count,
        "newcomer_difficulty_index": journey.newcomer_difficulty_index,
        "difficulty_note": journey.difficulty_note,
        "reliability_note": journey.reliability_note,
        "monte_carlo_on_time_pct": journey.monte_carlo_on_time_pct,
        "simulated_on_time_pct": journey.simulated_on_time_pct,
        "probability_data_quality": journey.probability_data_quality,
        "crowding_level": _crowding_for_journey(journey),
        "recommendation_reason": journey.recommendation_reason,
        "data_quality": journey.data_quality,
        "backup_journey_id": journey.backup_journey_id,
        "legs": [
            {
                "leg_index": leg.leg_index,
                "mode": leg.mode,
                "provider_code": leg.provider_code,
                "provider_name": leg.provider_name,
                "route_id": leg.route_id,
                "trip_id": leg.trip_id,
                "from_stop_id": leg.from_stop_id,
                "to_stop_id": leg.to_stop_id,
                "from_name": leg.from_name,
                "to_name": leg.to_name,
                "departure_time": sec_to_hhmm(leg.departure_sec),
                "arrival_time": sec_to_hhmm(leg.arrival_sec),
                "duration_min": max(1, round(leg.duration_sec / 60)),
                "distance_m": leg.distance_m,
                "fare_inr": leg.fare_inr,
                "fare_is_estimated": leg.fare_is_estimated,
                "data_quality": leg.data_quality,
                "coordinates": leg.coordinates,
                "instructions": leg.instructions,
            }
            for leg in journey.legs
        ],
    }


@router.post("/journeys/leave-by")
def calculate_leave_by(req: LeaveByRequest) -> dict:
    """Flagship Deadline-Aware Departure Engine (80% / 90% / 95% / 99% reliability)."""
    catalog = get_transit_registry().get_city(req.city_code)
    if not catalog:
        raise UniMoveError(
            code="CITY_NOT_FOUND",
            message=f"City '{req.city_code}' is not configured.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    store = get_app_store()
    router_engine = MultimodalGraphRouter(catalog)
    req_arr_sec = hhmmss_to_sec(f"{req.required_arrival_hhmm}:00")
    typical_dep_sec = max(6 * 3600, req_arr_sec - 3600)

    typical_journey = router_engine.find_shortest_path(
        origin_label=req.origin.label,
        origin_lat=req.origin.lat,
        origin_lon=req.origin.lon,
        dest_label=req.destination.label,
        dest_lat=req.destination.lat,
        dest_lon=req.destination.lon,
        departure_sec=typical_dep_sec,
        preference=req.preference,
        max_walk_m=req.max_walk_m,
        allow_paid_connectors=True,
        allow_direct_road=False,
    )
    if not typical_journey:
        raise UniMoveError(
            code="NO_ROUTE_FOUND",
            message="No transit path found to compute Smart Leave-By.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    result = smart_leave_by_calculator(
        typical_journey=typical_journey,
        required_arrival_sec=req_arr_sec,
        desired_probability_pct=req.desired_probability_pct,
        context=store.intelligence,
        trials=1000,
    )
    return {
        "required_arrival_time": result.required_arrival_time,
        "typical_journey_min": result.typical_journey_min,
        "reliability_buffer_min": result.reliability_buffer_min,
        "personal_walk_extra_min": result.personal_walk_extra_min,
        "desired_probability_pct": result.desired_probability_pct,
        "achieved_probability_pct": result.achieved_probability_pct,
        "recommended_departure_time": result.recommended_departure_time,
        "expected_arrival_time": result.expected_arrival_time,
        "trials": result.trials,
        "observed_sample_count": result.observed_sample_count,
        "data_quality": result.data_quality,
        "note": result.note,
    }


@router.post("/journeys/plan")
def plan_journeys(req: JourneyPlanRequest) -> dict:
    registry = get_transit_registry()
    catalog = registry.get_city(req.city_code)
    if not catalog:
        raise UniMoveError(
            code="CITY_NOT_FOUND",
            message=f"City '{req.city_code}' is not configured.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    store = get_app_store()
    router_engine = MultimodalGraphRouter(catalog)
    target_sec = hhmmss_to_sec(f"{req.target_time_hhmm}:00")

    journeys, rec_dep_sec, backup = rank_and_enrich_journeys(
        catalog=catalog,
        router=router_engine,
        context=store.intelligence,
        origin_label=req.origin.label,
        origin_lat=req.origin.lat,
        origin_lon=req.origin.lon,
        dest_label=req.destination.label,
        dest_lat=req.destination.lat,
        dest_lon=req.destination.lon,
        time_mode=req.time_mode,
        target_sec=target_sec,
        budget_inr=req.budget_inr,
        preference=req.preference,
        accessible_only=req.accessible_only,
        max_walk_m=req.max_walk_m,
        avoid_modes=set(req.avoid_modes),
        desired_probability_pct=req.desired_probability_pct,
    )

    if not journeys:
        raise UniMoveError(
            code="NO_ROUTE_FOUND",
            message="No feasible multimodal route found for the requested constraints.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    for j in journeys:
        store.journeys[j.journey_id] = j
    if backup:
        store.journeys[backup.journey_id] = backup
        store.backup_journeys[backup.journey_id] = backup

    plan_matrix = build_precomputed_plans(journeys[0], backup)
    return {
        "request_id": str(uuid.uuid4()),
        "city_code": catalog.city.code,
        "recommended_departure_time": sec_to_hhmm(rec_dep_sec),
        "journeys": [serialize_journey(j) for j in journeys],
        "precomputed_plans": [
            {
                "plan_label": row.plan_label,
                "title": row.title,
                "expected_arrival": row.expected_arrival,
                "estimated_fare_inr": row.estimated_fare_inr,
                "condition": row.condition,
                "journey_id": row.journey_id,
                "data_quality": row.data_quality,
            }
            for row in plan_matrix
        ],
    }


@router.get("/journeys/{journey_id}")
def get_journey(journey_id: str) -> dict:
    store = get_app_store()
    journey = store.journeys.get(journey_id)
    if not journey:
        raise UniMoveError(
            code="JOURNEY_NOT_FOUND",
            message=f"Journey '{journey_id}' not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    backup = (
        store.journeys.get(journey.backup_journey_id)
        if journey.backup_journey_id
        else None
    )
    plan_matrix = build_precomputed_plans(journey, backup)
    return {
        "journey": serialize_journey(journey),
        "backup_journey": serialize_journey(backup) if backup else None,
        "precomputed_plans": [
            {
                "plan_label": row.plan_label,
                "title": row.title,
                "expected_arrival": row.expected_arrival,
                "estimated_fare_inr": row.estimated_fare_inr,
                "condition": row.condition,
                "journey_id": row.journey_id,
                "data_quality": row.data_quality,
            }
            for row in plan_matrix
        ],
    }
