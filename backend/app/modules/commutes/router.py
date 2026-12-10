"""Saved commutes, personal learning, and notifications endpoints."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field

from app.core.enums import PreferencePriority
from app.core.exceptions import UniMoveError
from app.core.state import CommuteLog, SavedCommute, get_app_store
from app.modules.auth.router import get_optional_owner_key
from app.modules.intelligence.engine import (
    build_precomputed_plans,
    rank_and_enrich_journeys,
    smart_leave_by_calculator,
)
from app.modules.routing.engine import MultimodalGraphRouter
from app.modules.routing.router import serialize_journey
from app.modules.transit.models import hhmmss_to_sec
from app.modules.transit.store import get_transit_registry

router = APIRouter(tags=["commutes"])


class CreateCommuteRequest(BaseModel):
    label: str = Field(min_length=2, max_length=80)
    origin_name: str = Field(min_length=2, max_length=200)
    origin_lat: float = Field(ge=-90, le=90)
    origin_lon: float = Field(ge=-180, le=180)
    dest_name: str = Field(min_length=2, max_length=200)
    dest_lat: float = Field(ge=-90, le=90)
    dest_lon: float = Field(ge=-180, le=180)
    weekdays: list[int] = Field(default_factory=lambda: [1, 2, 3, 4, 5])
    arrival_deadline_hhmm: str = Field(default="09:30", pattern=r"^\d{2}:\d{2}$")
    max_budget_inr: float = Field(default=100.0, ge=0, le=5000)
    preference: PreferencePriority = PreferencePriority.RELIABLE
    reminder_minutes_before: int = Field(default=15, ge=5, le=120)


class LogTripRequest(BaseModel):
    weekday: str = Field(default="Mon", pattern=r"^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)$")
    actual_duration_min: int = Field(ge=1, le=600)
    actual_fare_inr: float = Field(ge=0, le=10000)
    primary_mode: str = Field(default="metro")
    on_time: bool = True
    missed_connection: bool = False


def _serialize_commute(c: SavedCommute) -> dict:
    return {
        "commute_id": c.commute_id,
        "label": c.label,
        "origin_name": c.origin_name,
        "origin_lat": c.origin_lat,
        "origin_lon": c.origin_lon,
        "dest_name": c.dest_name,
        "dest_lat": c.dest_lat,
        "dest_lon": c.dest_lon,
        "weekdays": c.weekdays,
        "arrival_deadline_hhmm": c.arrival_deadline_hhmm,
        "max_budget_inr": c.max_budget_inr,
        "preference": c.preference,
        "reminder_minutes_before": c.reminder_minutes_before,
    }


@router.get("/commutes")
def list_commutes(
    owner_key: Annotated[str, Depends(get_optional_owner_key)],
) -> dict:
    store = get_app_store()
    items = [
        _serialize_commute(c)
        for c in store.commutes.values()
        if c.owner_key in (owner_key, "guest")
    ]
    return {"commutes": items}


@router.post("/commutes", status_code=status.HTTP_201_CREATED)
def create_commute(
    req: CreateCommuteRequest,
    owner_key: Annotated[str, Depends(get_optional_owner_key)],
) -> dict:
    store = get_app_store()
    cid = f"commute-{uuid.uuid4().hex[:8]}"
    commute = SavedCommute(
        commute_id=cid,
        owner_key=owner_key,
        label=req.label,
        origin_name=req.origin_name,
        origin_lat=req.origin_lat,
        origin_lon=req.origin_lon,
        dest_name=req.dest_name,
        dest_lat=req.dest_lat,
        dest_lon=req.dest_lon,
        weekdays=req.weekdays,
        arrival_deadline_hhmm=req.arrival_deadline_hhmm,
        max_budget_inr=req.max_budget_inr,
        preference=req.preference,
        reminder_minutes_before=req.reminder_minutes_before,
    )
    store.commutes[cid] = commute
    return {"commute": _serialize_commute(commute)}


@router.delete("/commutes/{commute_id}")
def delete_commute(commute_id: str) -> dict:
    store = get_app_store()
    if commute_id not in store.commutes:
        raise UniMoveError(
            code="COMMUTE_NOT_FOUND",
            message=f"Saved commute '{commute_id}' not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    store.commutes.pop(commute_id)
    return {"status": "deleted", "commute_id": commute_id}


@router.get("/commutes/{commute_id}/advice")
def commute_advice(commute_id: str) -> dict:
    store = get_app_store()
    commute = store.commutes.get(commute_id)
    if not commute:
        raise UniMoveError(
            code="COMMUTE_NOT_FOUND",
            message=f"Saved commute '{commute_id}' not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    catalog = get_transit_registry().get_city("pune")
    assert catalog is not None
    router_engine = MultimodalGraphRouter(catalog)
    target_sec = hhmmss_to_sec(f"{commute.arrival_deadline_hhmm}:00")
    journeys, _, backup = rank_and_enrich_journeys(
        catalog=catalog,
        router=router_engine,
        context=store.intelligence,
        origin_label=commute.origin_name,
        origin_lat=commute.origin_lat,
        origin_lon=commute.origin_lon,
        dest_label=commute.dest_name,
        dest_lat=commute.dest_lat,
        dest_lon=commute.dest_lon,
        time_mode="arrive_by",
        target_sec=target_sec,
        budget_inr=commute.max_budget_inr,
        preference=commute.preference,
        accessible_only=False,
        max_walk_m=1200,
        avoid_modes=set(),
    )
    for j in journeys:
        store.journeys[j.journey_id] = j
    if backup:
        store.journeys[backup.journey_id] = backup

    primary = journeys[0] if journeys else None
    leave_by = (
        smart_leave_by_calculator(
            typical_journey=primary,
            required_arrival_sec=target_sec,
            desired_probability_pct=90,
            context=store.intelligence,
            trials=1000,
        )
        if primary
        else None
    )
    precomputed = build_precomputed_plans(primary, backup) if primary else []

    generic_walk_1, generic_inter, generic_walk_2 = 5, 4, 6
    factor = store.intelligence.personal_walk_speed_factor
    extra_inter = store.intelligence.personal_interchange_extra_min
    pers_walk_1 = round(generic_walk_1 * factor)
    pers_inter = generic_inter + extra_inter
    pers_walk_2 = round(generic_walk_2 * factor)
    generic_total = generic_walk_1 + generic_inter + generic_walk_2
    pers_total = pers_walk_1 + pers_inter + pers_walk_2

    return {
        "commute": _serialize_commute(commute),
        "recommended_departure_time": (
            leave_by.recommended_departure_time if leave_by else "08:12"
        ),
        "expected_arrival_time": (
            leave_by.expected_arrival_time if leave_by else "09:18"
        ),
        "on_time_probability_pct": (
            leave_by.achieved_probability_pct if leave_by else None
        ),
        "probability_data_quality": (
            leave_by.data_quality if leave_by else "unavailable"
        ),
        "reliability_buffer_min": (
            leave_by.reliability_buffer_min if leave_by else 8
        ),
        "personal_learning_buffer_min": round(
            store.intelligence.personal_extra_buffer_sec / 60
        ),
        "personal_walk_comparison": {
            "rows": [
                {
                    "segment": "Walk to first stop",
                    "generic_min": generic_walk_1,
                    "personalized_min": pers_walk_1,
                },
                {
                    "segment": "Transit interchange",
                    "generic_min": generic_inter,
                    "personalized_min": pers_inter,
                },
                {
                    "segment": "Final walk to destination",
                    "generic_min": generic_walk_2,
                    "personalized_min": pers_walk_2,
                },
            ],
            "generic_total_min": generic_total,
            "personalized_total_min": pers_total,
            "delta_min": pers_total - generic_total,
        },
        "alerts": [
            {
                "title": d.title,
                "description": d.description,
                "severity": d.severity,
                "data_quality": d.data_quality,
            }
            for d in catalog.disruptions
            if d.is_active
        ],
        "recommended_journey": serialize_journey(primary) if primary else None,
        "alternatives": [serialize_journey(j) for j in journeys[1:]],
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
            for row in precomputed
        ],
    }


@router.post("/commutes/{commute_id}/logs", status_code=status.HTTP_201_CREATED)
def log_commute_trip(
    commute_id: str,
    req: LogTripRequest,
    owner_key: Annotated[str, Depends(get_optional_owner_key)],
) -> dict:
    """Record actual trip duration & fare (Module 11: personal commute learning)."""
    store = get_app_store()
    if commute_id not in store.commutes:
        raise UniMoveError(
            code="COMMUTE_NOT_FOUND",
            message=f"Saved commute '{commute_id}' not found.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    entry = CommuteLog(
        log_id=str(uuid.uuid4()),
        commute_id=commute_id,
        owner_key=owner_key,
        weekday=req.weekday,
        actual_duration_min=req.actual_duration_min,
        actual_fare_inr=req.actual_fare_inr,
        primary_mode=req.primary_mode,
        on_time=req.on_time,
        missed_connection=req.missed_connection,
        logged_at=datetime.now(UTC).isoformat(),
    )
    store.commute_logs.append(entry)

    commute_logs = [l for l in store.commute_logs if l.commute_id == commute_id]
    late_count = sum(1 for l in commute_logs if not l.on_time)
    if late_count >= 1:
        store.intelligence.personal_extra_buffer_sec = min(900, late_count * 180)
        store.intelligence.personal_walk_speed_factor = min(
            1.6, round(1.0 + late_count * 0.1, 2)
        )

    return {
        "log_id": entry.log_id,
        "personal_extra_buffer_min": round(
            store.intelligence.personal_extra_buffer_sec / 60
        ),
        "precise_location_stored": False,
    }


@router.get("/notifications")
def list_notifications(
    owner_key: Annotated[str, Depends(get_optional_owner_key)],
) -> dict:
    store = get_app_store()
    items = [
        {
            "notification_id": n.notification_id,
            "category": n.category,
            "title": n.title,
            "body": n.body,
            "is_read": n.is_read,
            "created_at": n.created_at,
        }
        for n in store.notifications
        if n.owner_key in (owner_key, "guest")
    ]
    return {"notifications": items}


@router.post("/notifications/{notification_id}/read")
def mark_notification_read(notification_id: str) -> dict:
    store = get_app_store()
    for n in store.notifications:
        if n.notification_id == notification_id:
            n.is_read = True
            return {"status": "read", "notification_id": notification_id}
    raise UniMoveError(
        code="NOTIFICATION_NOT_FOUND",
        message="Notification not found.",
        status_code=status.HTTP_404_NOT_FOUND,
    )
