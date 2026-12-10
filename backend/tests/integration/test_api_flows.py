"""Integration tests for planning, active journey recovery, privacy, and admin APIs."""

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.core.state import reset_app_store
from app.main import create_app


def _make_client() -> TestClient:
    reset_app_store()
    app = create_app(Settings(app_env="test", database_url=None))
    return TestClient(app)


def test_plan_active_journey_replay_and_recovery_flow() -> None:
    client = _make_client()

    # 1. Plan multimodal journey without login (guest-first)
    plan_res = client.post(
        "/api/v1/journeys/plan",
        json={
            "city_code": "pune",
            "origin": {"label": "Kothrud Depot", "lat": 18.5074, "lon": 73.8077},
            "destination": {"label": "Pimpri", "lat": 18.6238, "lon": 73.8021},
            "time_mode": "depart_later",
            "target_time_hhmm": "08:00",
            "preference": "reliable",
        },
    )
    assert plan_res.status_code == 200
    plan_data = plan_res.json()
    assert len(plan_data["journeys"]) >= 1
    journey_id = plan_data["journeys"][0]["journey_id"]

    # 2. Start Active Journey & test FSM transition validation
    start_res = client.post("/api/v1/active-journeys", json={"journey_id": journey_id})
    assert start_res.status_code == 200
    assert start_res.json()["state"] in ("walking", "waiting")

    bad_tx = client.post(
        f"/api/v1/active-journeys/{journey_id}/transition",
        json={"target_state": "planned"},
    )
    assert bad_tx.status_code == 409

    # 3. Admin replay injects simulated delay -> journey enters disrupted state
    sim_res = client.post(
        "/api/v1/admin/replay/simulate",
        json={"journey_id": journey_id, "route_id": "PMPML_108", "delay_minutes": 15},
    )
    assert sim_res.status_code == 200
    assert sim_res.json()["data_quality"] == "simulated"

    # 4. Recovery options require user confirmation before switching
    rec_res = client.get(f"/api/v1/active-journeys/{journey_id}/recovery-options")
    assert rec_res.status_code == 200
    rec_data = rec_res.json()
    assert rec_data["requires_user_confirmation"] is True
    assert len(rec_data["recovery_options"]) >= 1

    rec_id = rec_data["recovery_options"][0]["recovery_journey_id"]
    unconfirmed = client.post(
        f"/api/v1/active-journeys/{journey_id}/switch",
        json={"recovery_journey_id": rec_id, "confirmed": False},
    )
    assert unconfirmed.status_code == 400

    confirmed = client.post(
        f"/api/v1/active-journeys/{journey_id}/switch",
        json={"recovery_journey_id": rec_id, "confirmed": True},
    )
    assert confirmed.status_code == 200
    assert confirmed.json()["journey_id"] == rec_id


def test_auth_commutes_insights_and_privacy_deletion() -> None:
    client = _make_client()

    reg = client.post(
        "/api/v1/auth/register",
        json={
            "email": "sachin@example.com",
            "password": "securepassword",
            "display_name": "Sachin",
        },
    )
    assert reg.status_code == 201
    token = reg.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Create commute & log actual trip
    c_res = client.post(
        "/api/v1/commutes",
        headers=headers,
        json={
            "label": "Home -> Office",
            "origin_name": "Deccan",
            "origin_lat": 18.5161,
            "origin_lon": 73.8415,
            "dest_name": "Ramwadi",
            "dest_lat": 18.554,
            "dest_lon": 73.9145,
            "arrival_deadline_hhmm": "09:30",
            "max_budget_inr": 90.0,
        },
    )
    assert c_res.status_code == 201
    cid = c_res.json()["commute"]["commute_id"]

    advice = client.get(f"/api/v1/commutes/{cid}/advice", headers=headers)
    assert advice.status_code == 200
    assert advice.json()["recommended_journey"] is not None

    log_res = client.post(
        f"/api/v1/commutes/{cid}/logs",
        headers=headers,
        json={"actual_duration_min": 42, "actual_fare_inr": 35, "primary_mode": "metro", "on_time": True},
    )
    assert log_res.status_code == 201
    assert log_res.json()["precise_location_stored"] is False

    insights = client.get("/api/v1/insights/monthly?month=2026-12", headers=headers)
    assert insights.status_code == 200
    assert insights.json()["total_journeys"] >= 1

    # Delete history & account
    del_hist = client.delete("/api/v1/users/me/commute-history", headers=headers)
    assert del_hist.status_code == 200
    del_acc = client.delete("/api/v1/users/me", headers=headers)
    assert del_acc.status_code == 200

    me_after = client.get("/api/v1/users/me", headers=headers)
    assert me_after.json()["mode"] == "guest"


def test_admin_portal_and_dataset_quality() -> None:
    client = _make_client()
    qual = client.get("/api/v1/admin/datasets/quality")
    assert qual.status_code == 200
    assert qual.json()["observations_summary"]["strictly_separated"] is True

    admin_html = client.get("/admin")
    assert admin_html.status_code == 200
    assert "UniMove AI" in admin_html.text


def test_smart_leave_by_and_weekday_insights_endpoints() -> None:
    client = _make_client()
    leave_res = client.post(
        "/api/v1/journeys/leave-by",
        json={
            "city_code": "pune",
            "origin": {"label": "Kothrud Depot", "lat": 18.5074, "lon": 73.8077},
            "destination": {"label": "COEP", "lat": 18.5293, "lon": 73.8565},
            "required_arrival_hhmm": "09:30",
            "desired_probability_pct": 95,
        },
    )
    assert leave_res.status_code == 200
    data = leave_res.json()
    assert data["desired_probability_pct"] == 95
    assert data["trials"] == 1000
    assert data["data_quality"] == "simulated"

    insights = client.get("/api/v1/insights/monthly?month=2026-12")
    assert insights.status_code == 200
    ins_data = insights.json()
    assert len(ins_data["weekday_averages"]) == 5
    assert "missed_connections" in ins_data
    assert "personal_walk_comparison" in ins_data


def test_active_journey_rehydrates_after_serverless_cold_start() -> None:
    client = _make_client()
    plan_res = client.post(
        "/api/v1/journeys/plan",
        json={
            "city_code": "pune",
            "origin": {"label": "Kothrud Depot", "lat": 18.5074, "lon": 73.8077},
            "destination": {"label": "COEP", "lat": 18.5293, "lon": 73.8565},
            "time_mode": "arrive_by",
            "target_time_hhmm": "09:30",
        },
    )
    journey = plan_res.json()["journeys"][0]

    # Simulate fresh serverless worker memory
    reset_app_store()

    start_res = client.post(
        "/api/v1/active-journeys",
        json={"journey_id": journey["journey_id"], "journey_payload": journey},
    )
    assert start_res.status_code == 200
    assert start_res.json()["journey_id"] == journey["journey_id"]
