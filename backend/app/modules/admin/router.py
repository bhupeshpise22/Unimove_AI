"""Admin Web UI (/admin) and dataset quality / replay simulation endpoints."""

from __future__ import annotations

from dataclasses import asdict
from datetime import UTC, datetime

from fastapi import APIRouter, status
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field

from app.core.enums import DataQuality, JourneyState
from app.core.exceptions import UniMoveError
from app.core.state import get_app_store
from app.modules.transit.store import get_transit_registry

router = APIRouter(tags=["admin"])


class ReplaySimulateRequest(BaseModel):
    journey_id: str | None = None
    route_id: str = Field(default="PMPML_108")
    delay_minutes: int = Field(default=12, ge=1, le=90)


@router.get("/api/v1/admin/datasets/quality")
def dataset_quality() -> dict:
    registry = get_transit_registry()
    reports = [asdict(cat.quality_report()) for cat in registry.cities.values()]
    store = get_app_store()
    observed_count = sum(
        1 for o in store.intelligence.observations if o.source_type == "observed"
    )
    simulated_count = sum(
        1 for o in store.intelligence.observations if o.source_type == "simulated"
    )
    return {
        "cities": reports,
        "observations_summary": {
            "observed_count": observed_count,
            "simulated_count": simulated_count,
            "strictly_separated": True,
        },
    }


@router.post("/api/v1/admin/datasets/import")
def reload_datasets() -> dict:
    registry = get_transit_registry()
    registry.load_all_cities()
    return {
        "status": "reloaded",
        "cities": [asdict(cat.quality_report()) for cat in registry.cities.values()],
    }


@router.post("/api/v1/admin/replay/simulate")
def simulate_replay(req: ReplaySimulateRequest) -> dict:
    """Inject a strictly tagged simulated delay to demonstrate transfer recovery."""
    store = get_app_store()
    store.add_simulated_delay(req.route_id, req.delay_minutes * 60)

    updated_journey_id: str | None = None
    if req.journey_id:
        record = store.active_journeys.get(req.journey_id)
        if not record:
            raise UniMoveError(
                code="ACTIVE_JOURNEY_NOT_FOUND",
                message=f"Active journey '{req.journey_id}' not found.",
                status_code=status.HTTP_404_NOT_FOUND,
            )
        record.simulated_delay_sec = req.delay_minutes * 60
        prev = record.state
        if record.state not in (JourneyState.COMPLETED, JourneyState.CANCELLED):
            record.state = JourneyState.DISRUPTED
            record.history.append(
                {
                    "from": prev.value,
                    "to": JourneyState.DISRUPTED.value,
                    "timestamp": datetime.now(UTC).isoformat(),
                    "note": f"Simulated {req.delay_minutes} min delay on {req.route_id}",
                }
            )
        updated_journey_id = record.journey_id

    return {
        "status": "simulated",
        "data_quality": DataQuality.SIMULATED,
        "route_id": req.route_id,
        "delay_minutes": req.delay_minutes,
        "updated_active_journey_id": updated_journey_id,
    }


@router.get("/admin", response_class=HTMLResponse)
def admin_dashboard() -> HTMLResponse:
    registry = get_transit_registry()
    store = get_app_store()
    city_rows = ""
    for cat in registry.cities.values():
        rep = cat.quality_report()
        city_rows += (
            f"<tr><td>{rep.city_code}</td><td>{rep.dataset_version}</td>"
            f"<td>{rep.stop_count}</td><td>{rep.route_count}</td>"
            f"<td>{rep.trip_count}</td><td>{rep.walking_link_count}</td>"
            f"<td>{rep.interchange_count}</td><td>{int(rep.accessible_stop_ratio*100)}%</td>"
            f"<td>{len(rep.validation_errors)}</td></tr>"
        )
    obs_count = sum(1 for o in store.intelligence.observations if o.source_type == "observed")
    sim_count = sum(1 for o in store.intelligence.observations if o.source_type == "simulated")

    html = f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>UniMove AI — Admin Portal</title>
  <style>
    body {{ font-family: Inter, system-ui, sans-serif; background:#0F172A; color:#F8FAFC; margin:0; padding:24px; }}
    .wrap {{ max-width:960px; margin:0 auto; }}
    .card {{ background:#1E293B; border:1px solid #334155; border-radius:14px; padding:20px; margin-bottom:20px; }}
    table {{ width:100%; border-collapse:collapse; font-size:14px; }}
    th, td {{ text-align:left; padding:10px; border-bottom:1px solid #334155; }}
    th {{ color:#94A3B8; }}
    .badge {{ display:inline-block; padding:4px 10px; border-radius:999px; font-size:12px; font-weight:600; }}
    .blue {{ background:#2563EB33; color:#60A5FA; }}
    .amber {{ background:#F59E0B33; color:#FBBF24; }}
    button {{ background:#2563EB; color:#fff; border:0; border-radius:10px; padding:10px 16px; font-weight:600; cursor:pointer; }}
  </style>
</head>
<body>
  <div class="wrap">
    <h1>UniMove AI — Operations &amp; Dataset Admin</h1>
    <div class="card">
      <h2>Transit Dataset Quality</h2>
      <table>
        <thead>
          <tr><th>City</th><th>Version</th><th>Stops</th><th>Routes</th><th>Trips</th><th>Walk Links</th><th>Interchanges</th><th>Accessible</th><th>Errors</th></tr>
        </thead>
        <tbody>{city_rows}</tbody>
      </table>
      <p style="margin-top:14px">
        <button onclick="fetch('/api/v1/admin/datasets/import', {{method:'POST'}}).then(()=>location.reload())">Re-import &amp; Validate Datasets</button>
      </p>
    </div>
    <div class="card">
      <h2>Observation vs Simulation Separation</h2>
      <p><span class="badge blue">Observed records: {obs_count}</span> &nbsp; <span class="badge amber">Simulated replay records: {sim_count}</span></p>
      <p>Active journeys tracked in session: <strong>{len(store.active_journeys)}</strong> | Passenger reports: <strong>{len(store.reports)}</strong></p>
      <button onclick="fetch('/api/v1/admin/replay/simulate', {{method:'POST', headers:{{'Content-Type':'application/json'}}, body:JSON.stringify({{route_id:'PMPML_108', delay_minutes:12}})}}).then(()=>location.reload())">Inject 12-min Simulated Replay Delay (PMPML_108)</button>
    </div>
  </div>
</body>
</html>"""
    return HTMLResponse(content=html)
