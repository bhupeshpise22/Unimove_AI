"""Monthly travel analytics (Module 12) and passenger reporting endpoints."""

from __future__ import annotations

import uuid
from collections import Counter, defaultdict
from datetime import UTC, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, Field

from app.core.enums import DataQuality
from app.core.state import PassengerReport, get_app_store
from app.modules.auth.router import get_optional_owner_key
from app.modules.intelligence.engine import ObservationRecord

router = APIRouter(tags=["analytics-reports"])

WEEKDAYS_ORDER = ["Mon", "Tue", "Wed", "Thu", "Fri"]


class ReportCreateRequest(BaseModel):
    city_code: str = Field(default="pune")
    category: Literal[
        "delay", "crowding", "stop_issue", "fare_mismatch", "accessibility"
    ]
    route_id: str | None = None
    stop_id: str | None = None
    delay_minutes: int | None = Field(default=None, ge=0, le=180)
    crowding_level: Literal["Low", "Moderate", "High"] | None = None
    note: str = Field(min_length=3, max_length=500)


@router.get("/insights/monthly")
def monthly_insights(
    owner_key: Annotated[str, Depends(get_optional_owner_key)],
    month: str = Query(default="2026-12", pattern=r"^\d{4}-\d{2}$"),
) -> dict:
    """Module 12: Monthly travel analytics with weekday breakdown and personal insight."""
    store = get_app_store()
    logs = [
        l for l in store.commute_logs if l.owner_key in (owner_key, "guest")
    ]
    total_trips = len(logs)
    total_spend = round(sum(l.actual_fare_inr for l in logs), 2)
    total_duration = sum(l.actual_duration_min for l in logs)
    on_time_count = sum(1 for l in logs if l.on_time)
    missed_connections = sum(1 for l in logs if l.missed_connection)
    on_time_rate = round(on_time_count / total_trips, 3) if total_trips else None
    mode_counts = Counter(l.primary_mode for l in logs)

    # Compare against baseline Pune direct cab fare (~₹240/trip)
    baseline_cab_spend = total_trips * 240.0
    savings_vs_cab = round(max(0.0, baseline_cab_spend - total_spend), 2)

    transit_trips = sum(
        1 for l in logs if l.primary_mode in ("bus", "metro", "rail")
    )
    co2_saved_kg = round(transit_trips * 1.4, 2)

    by_day: dict[str, list[int]] = defaultdict(list)
    for l in logs:
        by_day[l.weekday].append(l.actual_duration_min)

    weekday_avg = [
        {
            "day": day,
            "avg_duration_min": round(sum(by_day[day]) / len(by_day[day]), 1)
            if by_day[day]
            else 0.0,
            "trip_count": len(by_day[day]),
        }
        for day in WEEKDAYS_ORDER
    ]

    # Generate actionable day-of-week insight from observed logs
    populated = [w for w in weekday_avg if w["trip_count"] > 0]
    personalized_insight = "Log weekday commutes to unlock day-of-week reliability patterns."
    if len(populated) >= 2:
        slowest = max(populated, key=lambda w: w["avg_duration_min"])
        fastest = min(populated, key=lambda w: w["avg_duration_min"])
        diff = round(slowest["avg_duration_min"] - fastest["avg_duration_min"])
        if diff >= 5:
            personalized_insight = (
                f"Your {slowest['day']} commute takes ~{diff} minutes longer than "
                f"{fastest['day']}. Consider leaving {max(5, diff // 2)} min earlier on {slowest['day']}."
            )
        else:
            personalized_insight = (
                "Your weekday commute durations are consistent across the week."
            )

    factor = store.intelligence.personal_walk_speed_factor
    extra_inter = store.intelligence.personal_interchange_extra_min
    generic_walk_1, generic_inter, generic_walk_2 = 5, 4, 6
    pers_walk_1 = round(generic_walk_1 * factor)
    pers_inter = generic_inter + extra_inter
    pers_walk_2 = round(generic_walk_2 * factor)

    return {
        "month": month,
        "total_journeys": total_trips,
        "total_spend_inr": total_spend,
        "total_duration_min": total_duration,
        "total_hours": round(total_duration / 60.0, 1),
        "avg_duration_min": round(total_duration / total_trips, 1) if total_trips else 0.0,
        "on_time_rate": on_time_rate,
        "missed_connections": missed_connections,
        "estimated_savings_vs_cab_inr": savings_vs_cab,
        "estimated_co2_saved_kg": co2_saved_kg,
        "mode_breakdown": dict(mode_counts),
        "weekday_averages": weekday_avg,
        "personalized_insight": personalized_insight,
        "personal_learning_buffer_min": round(
            store.intelligence.personal_extra_buffer_sec / 60
        ),
        "personal_walk_comparison": {
            "rows": [
                {
                    "segment": "Walk to bus/metro stop",
                    "generic_min": generic_walk_1,
                    "personalized_min": pers_walk_1,
                },
                {
                    "segment": "Station interchange",
                    "generic_min": generic_inter,
                    "personalized_min": pers_inter,
                },
                {
                    "segment": "Final walk",
                    "generic_min": generic_walk_2,
                    "personalized_min": pers_walk_2,
                },
            ],
            "generic_total_min": 15,
            "personalized_total_min": pers_walk_1 + pers_inter + pers_walk_2,
        },
        "data_quality": DataQuality.OBSERVED if total_trips else DataQuality.UNAVAILABLE,
        "note": (
            "Based on your saved trips — your location history is never stored."
            if total_trips
            else "Log completed trips to see your monthly commute summary."
        ),
    }


@router.get("/reports")
def list_reports() -> dict:
    store = get_app_store()
    return {
        "reports": [
            {
                "report_id": r.report_id,
                "city_code": r.city_code,
                "category": r.category,
                "route_id": r.route_id,
                "stop_id": r.stop_id,
                "delay_minutes": r.delay_minutes,
                "crowding_level": r.crowding_level,
                "note": r.note,
                "created_at": r.created_at,
                "data_quality": DataQuality.OBSERVED,
            }
            for r in store.reports
        ]
    }


@router.post("/reports", status_code=status.HTTP_201_CREATED)
def submit_report(req: ReportCreateRequest) -> dict:
    store = get_app_store()
    report = PassengerReport(
        report_id=str(uuid.uuid4()),
        city_code=req.city_code,
        category=req.category,
        route_id=req.route_id,
        stop_id=req.stop_id,
        delay_minutes=req.delay_minutes,
        crowding_level=req.crowding_level,
        note=req.note.strip(),
        created_at=datetime.now(UTC).isoformat(),
    )
    store.reports.append(report)
    if req.category == "delay" and req.delay_minutes is not None:
        store.intelligence.observations.append(
            ObservationRecord(
                city_code=req.city_code,
                route_id=req.route_id,
                stop_id=req.stop_id,
                delay_sec=req.delay_minutes * 60,
                source_type=DataQuality.OBSERVED.value,
            )
        )
    return {
        "report_id": report.report_id,
        "status": "recorded",
        "data_quality": DataQuality.OBSERVED,
    }
