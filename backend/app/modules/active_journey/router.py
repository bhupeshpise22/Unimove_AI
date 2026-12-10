"""Active journey FSM, telemetry check, and Plan B transfer recovery endpoints."""

from __future__ import annotations

from datetime import UTC, datetime

from fastapi import APIRouter, status
from pydantic import BaseModel, Field

from app.core.enums import DataQuality, JourneyState, PreferencePriority, TransportMode
from app.core.exceptions import UniMoveError
from app.core.state import ActiveJourneyRecord, get_app_store
from app.modules.intelligence.engine import (
    check_transfer_feasibility,
    compute_newcomer_difficulty_index,
)
from app.modules.routing.engine import (
    CandidateJourney,
    JourneyLegData,
    MultimodalGraphRouter,
)
from app.modules.routing.router import serialize_journey
from app.modules.transit.models import haversine_m, hhmmss_to_sec, sec_to_hhmm
from app.modules.transit.store import get_transit_registry

router = APIRouter(tags=["active-journey"])

ALLOWED_TRANSITIONS: dict[JourneyState, set[JourneyState]] = {
    JourneyState.PLANNED: {
        JourneyState.WALKING,
        JourneyState.WAITING,
        JourneyState.ONBOARD,
        JourneyState.CANCELLED,
    },
    JourneyState.WALKING: {
        JourneyState.WAITING,
        JourneyState.ONBOARD,
        JourneyState.DISRUPTED,
        JourneyState.PAUSED,
        JourneyState.COMPLETED,
        JourneyState.CANCELLED,
    },
    JourneyState.WAITING: {
        JourneyState.ONBOARD,
        JourneyState.DISRUPTED,
        JourneyState.PAUSED,
        JourneyState.CANCELLED,
    },
    JourneyState.ONBOARD: {
        JourneyState.TRANSFERRING,
        JourneyState.DISRUPTED,
        JourneyState.COMPLETED,
        JourneyState.PAUSED,
        JourneyState.CANCELLED,
    },
    JourneyState.TRANSFERRING: {
        JourneyState.WALKING,
        JourneyState.WAITING,
        JourneyState.ONBOARD,
        JourneyState.DISRUPTED,
        JourneyState.REPLANNING,
        JourneyState.PAUSED,
        JourneyState.CANCELLED,
    },
    JourneyState.DISRUPTED: {
        JourneyState.REPLANNING,
        JourneyState.ONBOARD,
        JourneyState.PAUSED,
        JourneyState.CANCELLED,
    },
    JourneyState.REPLANNING: {
        JourneyState.WALKING,
        JourneyState.WAITING,
        JourneyState.ONBOARD,
        JourneyState.CANCELLED,
    },
    JourneyState.PAUSED: {
        JourneyState.WALKING,
        JourneyState.WAITING,
        JourneyState.ONBOARD,
        JourneyState.TRANSFERRING,
        JourneyState.REPLANNING,
        JourneyState.CANCELLED,
    },
    JourneyState.COMPLETED: set(),
    JourneyState.CANCELLED: set(),
}


class StartActiveJourneyRequest(BaseModel):
    journey_id: str
    journey_payload: dict | None = None


def _rehydrate_journey(data: dict) -> CandidateJourney:
    """Reconstruct a CandidateJourney from client payload on stateless serverless cold starts."""
    legs = [
        JourneyLegData(
            leg_index=int(l["leg_index"]),
            mode=TransportMode(l["mode"]),
            provider_code=str(l["provider_code"]),
            provider_name=str(l["provider_name"]),
            route_id=l.get("route_id"),
            trip_id=l.get("trip_id"),
            from_stop_id=l.get("from_stop_id"),
            to_stop_id=l.get("to_stop_id"),
            from_name=str(l["from_name"]),
            to_name=str(l["to_name"]),
            departure_sec=hhmmss_to_sec(f"{l['departure_time']}:00"),
            arrival_sec=hhmmss_to_sec(f"{l['arrival_time']}:00"),
            duration_sec=int(l["duration_min"]) * 60,
            distance_m=int(l["distance_m"]),
            fare_inr=float(l["fare_inr"]),
            fare_is_estimated=bool(l["fare_is_estimated"]),
            data_quality=DataQuality(l["data_quality"]),
            coordinates=l.get("coordinates", []),
            instructions=str(l["instructions"]),
        )
        for l in data.get("legs", [])
    ]
    first_coord = legs[0].coordinates[0] if legs and legs[0].coordinates else [18.5074, 73.8077]
    last_coord = legs[-1].coordinates[-1] if legs and legs[-1].coordinates else [18.5293, 73.8565]
    return CandidateJourney(
        journey_id=str(data["journey_id"]),
        city_code=str(data.get("city_code", "pune")),
        origin_label=str(data["origin_label"]),
        dest_label=str(data["dest_label"]),
        origin_lat=float(first_coord[0]),
        origin_lon=float(first_coord[1]),
        dest_lat=float(last_coord[0]),
        dest_lon=float(last_coord[1]),
        departure_sec=hhmmss_to_sec(f"{data['departure_time']}:00"),
        arrival_sec=hhmmss_to_sec(f"{data['arrival_time']}:00"),
        total_duration_sec=int(data["total_duration_min"]) * 60,
        total_walk_m=int(data["total_walk_m"]),
        estimated_fare_inr=float(data["estimated_fare_inr"]),
        fare_data_quality=DataQuality(data.get("fare_data_quality", "estimated")),
        transfer_count=int(data["transfer_count"]),
        legs=legs,
        data_quality=DataQuality(data.get("data_quality", "scheduled")),
        rank_category=str(data.get("rank_category", "recommended")),
        newcomer_difficulty_index=float(data.get("newcomer_difficulty_index", 2.0)),
        difficulty_note=str(data.get("difficulty_note", "")),
        reliability_note=str(data.get("reliability_note", "")),
        recommendation_reason=str(data.get("recommendation_reason", "")),
    )


class TransitionRequest(BaseModel):
    target_state: JourneyState
    leg_index: int | None = Field(default=None, ge=0)
    note: str = Field(default="", max_length=200)


class TelemetryRequest(BaseModel):
    lat: float | None = Field(default=None, ge=-90, le=90)
    lon: float | None = Field(default=None, ge=-180, le=180)
    manual_stop_confirmed: bool = False
    observed_delay_min: int = Field(default=0, ge=0, le=120)


class SwitchJourneyRequest(BaseModel):
    recovery_journey_id: str
    confirmed: bool = False


def _serialize_active(record: ActiveJourneyRecord) -> dict:
    store = get_app_store()
    journey = store.journeys[record.journey_id]
    catalog = get_transit_registry().get_city(journey.city_code)
    transfer_check = (
        check_transfer_feasibility(
            journey, catalog, active_delay_sec=record.simulated_delay_sec
        )
        if catalog
        else None
    )
    projected_arr = journey.arrival_sec + record.simulated_delay_sec
    return {
        "journey_id": record.journey_id,
        "state": record.state,
        "current_leg_index": record.current_leg_index,
        "simulated_delay_min": round(record.simulated_delay_sec / 60),
        "expected_arrival_time": sec_to_hhmm(projected_arr),
        "transfer_at_risk": transfer_check.at_risk if transfer_check else False,
        "risk_reason": transfer_check.reason if transfer_check else "",
        "transfer_margin": (
            {
                "transfer_stop_name": transfer_check.transfer_stop_name,
                "interchange_arrival_time": transfer_check.interchange_arrival_hhmm,
                "walk_time_min": transfer_check.walk_time_min,
                "connecting_departure_time": transfer_check.connecting_departure_hhmm,
                "margin_min": transfer_check.margin_min,
                "at_risk": transfer_check.at_risk,
            }
            if transfer_check
            else None
        ),
        "history": record.history,
        "journey": serialize_journey(journey),
    }


@router.post("/active-journeys")
def start_active_journey(req: StartActiveJourneyRequest) -> dict:
    store = get_app_store()
    journey = store.journeys.get(req.journey_id)
    if not journey and req.journey_payload:
        journey = _rehydrate_journey(req.journey_payload)
        store.journeys[journey.journey_id] = journey
    if not journey:
        raise UniMoveError(
            code="JOURNEY_NOT_FOUND",
            message=f"Journey '{req.journey_id}' not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    initial_state = (
        JourneyState.WALKING
        if journey.legs and journey.legs[0].mode.value == "walk"
        else JourneyState.WAITING
    )
    record = ActiveJourneyRecord(
        journey_id=req.journey_id,
        state=initial_state,
        current_leg_index=0,
        history=[
            {
                "from": JourneyState.PLANNED.value,
                "to": initial_state.value,
                "timestamp": datetime.now(UTC).isoformat(),
                "note": "Journey started by passenger",
            }
        ],
    )
    store.active_journeys[req.journey_id] = record
    return _serialize_active(record)


@router.get("/active-journeys/{journey_id}")
def get_active_journey(journey_id: str) -> dict:
    store = get_app_store()
    record = store.active_journeys.get(journey_id)
    if not record:
        raise UniMoveError(
            code="ACTIVE_JOURNEY_NOT_FOUND",
            message=f"Active journey '{journey_id}' not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    return _serialize_active(record)


@router.post("/active-journeys/{journey_id}/transition")
def transition_active_journey(journey_id: str, req: TransitionRequest) -> dict:
    store = get_app_store()
    record = store.active_journeys.get(journey_id)
    if not record:
        raise UniMoveError(
            code="ACTIVE_JOURNEY_NOT_FOUND",
            message=f"Active journey '{journey_id}' not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    allowed = ALLOWED_TRANSITIONS.get(record.state, set())
    if req.target_state != record.state and req.target_state not in allowed:
        raise UniMoveError(
            code="INVALID_STATE_TRANSITION",
            message=f"Cannot transition from '{record.state}' to '{req.target_state}'.",
            status_code=status.HTTP_409_CONFLICT,
            details={"allowed": sorted(s.value for s in allowed)},
        )

    prev = record.state
    record.state = req.target_state
    journey = store.journeys[journey_id]
    if req.leg_index is not None:
        record.current_leg_index = min(req.leg_index, max(0, len(journey.legs) - 1))
    record.history.append(
        {
            "from": prev.value,
            "to": req.target_state.value,
            "timestamp": datetime.now(UTC).isoformat(),
            "note": req.note or "Manual transition",
        }
    )
    return _serialize_active(record)


@router.post("/active-journeys/{journey_id}/telemetry")
def process_telemetry(journey_id: str, req: TelemetryRequest) -> dict:
    """Ephemeral GPS proximity check (no location trail persisted) + transfer risk evaluation."""
    store = get_app_store()
    record = store.active_journeys.get(journey_id)
    if not record:
        raise UniMoveError(
            code="ACTIVE_JOURNEY_NOT_FOUND",
            message=f"Active journey '{journey_id}' not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    journey = store.journeys[journey_id]
    catalog = get_transit_registry().get_city(journey.city_code)

    distance_to_next_stop_m: int | None = None
    if req.lat is not None and req.lon is not None and journey.legs:
        leg = journey.legs[min(record.current_leg_index, len(journey.legs) - 1)]
        if leg.coordinates:
            target_coord = leg.coordinates[-1]
            distance_to_next_stop_m = haversine_m(
                req.lat, req.lon, target_coord[0], target_coord[1]
            )

    if req.observed_delay_min > 0:
        record.simulated_delay_sec = req.observed_delay_min * 60

    transfer_check = (
        check_transfer_feasibility(
            journey, catalog, active_delay_sec=record.simulated_delay_sec
        )
        if catalog
        else None
    )
    if (
        (transfer_check and transfer_check.at_risk) or req.observed_delay_min >= 10
    ) and record.state not in (
        JourneyState.DISRUPTED,
        JourneyState.REPLANNING,
        JourneyState.COMPLETED,
        JourneyState.CANCELLED,
    ):
        prev = record.state
        record.state = JourneyState.DISRUPTED
        record.history.append(
            {
                "from": prev.value,
                "to": JourneyState.DISRUPTED.value,
                "timestamp": datetime.now(UTC).isoformat(),
                "note": (
                    transfer_check.reason
                    if transfer_check and transfer_check.at_risk
                    else f"Observed {req.observed_delay_min} min delay on current trip."
                ),
            }
        )

    payload = _serialize_active(record)
    payload["ephemeral_check"] = {
        "distance_to_leg_end_m": distance_to_next_stop_m,
        "manual_stop_confirmed": req.manual_stop_confirmed,
        "gps_history_stored": False,
    }
    return payload


@router.get("/active-journeys/{journey_id}/recovery-options")
def get_recovery_options(
    journey_id: str,
    lat: float | None = None,
    lon: float | None = None,
) -> dict:
    """Replan Plan B options from current stop/position comparing extra fare, time, and ETA."""
    store = get_app_store()
    record = store.active_journeys.get(journey_id)
    if not record:
        raise UniMoveError(
            code="ACTIVE_JOURNEY_NOT_FOUND",
            message=f"Active journey '{journey_id}' not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    journey = store.journeys[journey_id]
    catalog = get_transit_registry().get_city(journey.city_code)
    if not catalog:
        raise UniMoveError(
            code="CITY_NOT_FOUND",
            message="City transit catalog missing.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    cur_leg = journey.legs[min(record.current_leg_index, len(journey.legs) - 1)]
    cur_lat = lat if lat is not None else cur_leg.coordinates[0][0]
    cur_lon = lon if lon is not None else cur_leg.coordinates[0][1]
    cur_label = cur_leg.from_name
    now_sec = cur_leg.departure_sec + record.simulated_delay_sec

    blocked_route = {cur_leg.route_id} if cur_leg.route_id else set()
    graph_router = MultimodalGraphRouter(catalog)
    options = []

    for pref, direct_only, title_prefix in [
        (PreferencePriority.RELIABLE, False, "Alternative transit"),
        (PreferencePriority.FASTEST, True, "Direct cab / auto"),
        (PreferencePriority.CHEAPEST, False, "Budget bus + walk"),
    ]:
        cand = graph_router.find_shortest_path(
            origin_label=cur_label,
            origin_lat=cur_lat,
            origin_lon=cur_lon,
            dest_label=journey.dest_label,
            dest_lat=journey.dest_lat,
            dest_lon=journey.dest_lon,
            departure_sec=now_sec,
            preference=pref,
            max_walk_m=1400,
            allow_paid_connectors=True,
            allow_direct_road=direct_only or pref == PreferencePriority.FASTEST,
            blocked_route_ids=blocked_route,
        )
        if not cand:
            continue
        diff, diff_note = compute_newcomer_difficulty_index(cand, catalog)
        cand.newcomer_difficulty_index = diff
        cand.difficulty_note = diff_note
        cand.rank_category = "backup"
        store.journeys[cand.journey_id] = cand
        extra_fare = round(cand.estimated_fare_inr - journey.estimated_fare_inr, 2)
        extra_min = round((cand.arrival_sec - journey.arrival_sec) / 60)
        mode_chain = " -> ".join(l.mode.value.replace("_", " ").title() for l in cand.legs)
        options.append(
            {
                "recovery_journey_id": cand.journey_id,
                "summary": f"{title_prefix}: {mode_chain}",
                "extra_fare_inr": extra_fare,
                "extra_duration_min": extra_min,
                "expected_arrival": sec_to_hhmm(cand.arrival_sec),
                "total_fare_inr": cand.estimated_fare_inr,
                "data_quality": (
                    DataQuality.SIMULATED
                    if record.simulated_delay_sec > 0
                    else cand.data_quality
                ),
                "journey": serialize_journey(cand),
            }
        )

    # Deduplicate by mode/route summary
    unique_options = []
    seen = set()
    for opt in options:
        key = opt["summary"]
        if key not in seen:
            seen.add(key)
            unique_options.append(opt)

    transfer_check = check_transfer_feasibility(
        journey, catalog, active_delay_sec=record.simulated_delay_sec
    )
    return {
        "journey_id": journey_id,
        "current_state": record.state,
        "transfer_at_risk": transfer_check.at_risk,
        "risk_reason": transfer_check.reason,
        "requires_user_confirmation": True,
        "recovery_options": unique_options,
    }


@router.post("/active-journeys/{journey_id}/switch")
def switch_to_recovery_journey(journey_id: str, req: SwitchJourneyRequest) -> dict:
    """Require explicit user confirmation before switching active journey."""
    if not req.confirmed:
        raise UniMoveError(
            code="CONFIRMATION_REQUIRED",
            message="Explicit user confirmation is required before switching to a backup journey.",
            status_code=status.HTTP_400_BAD_REQUEST,
        )
    store = get_app_store()
    old_record = store.active_journeys.get(journey_id)
    new_journey = store.journeys.get(req.recovery_journey_id)
    if not old_record or not new_journey:
        raise UniMoveError(
            code="JOURNEY_NOT_FOUND",
            message="Original active journey or recovery journey not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    old_record.state = JourneyState.CANCELLED
    old_record.history.append(
        {
            "from": JourneyState.DISRUPTED.value,
            "to": JourneyState.CANCELLED.value,
            "timestamp": datetime.now(UTC).isoformat(),
            "note": f"Switched to Plan B ({req.recovery_journey_id})",
        }
    )

    new_state = (
        JourneyState.WALKING
        if new_journey.legs and new_journey.legs[0].mode.value == "walk"
        else JourneyState.WAITING
    )
    new_record = ActiveJourneyRecord(
        journey_id=new_journey.journey_id,
        state=new_state,
        current_leg_index=0,
        history=[
            {
                "from": JourneyState.REPLANNING.value,
                "to": new_state.value,
                "timestamp": datetime.now(UTC).isoformat(),
                "note": f"User confirmed switch from {journey_id}",
            }
        ],
    )
    store.active_journeys[new_journey.journey_id] = new_record
    return _serialize_active(new_record)
