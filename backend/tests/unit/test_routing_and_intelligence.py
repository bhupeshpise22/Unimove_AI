"""Unit tests for Pune dataset, multimodal routing, intelligence modules, and providers."""

from app.core.enums import DataQuality, PreferencePriority
from app.modules.intelligence.engine import (
    IntelligenceContext,
    ObservationRecord,
    build_precomputed_plans,
    check_transfer_feasibility,
    compute_newcomer_difficulty_index,
    historical_delay_predictor,
    monte_carlo_reliability,
    rank_and_enrich_journeys,
    smart_leave_by_calculator,
)
from app.modules.providers.router import ADAPTERS
from app.modules.routing.engine import MultimodalGraphRouter
from app.modules.transit.models import hhmmss_to_sec
from app.modules.transit.store import get_transit_registry


def test_pune_dataset_loads_without_validation_errors() -> None:
    registry = get_transit_registry()
    pune = registry.get_city("pune")
    assert pune is not None
    report = pune.quality_report()
    assert report.validation_errors == []
    assert report.stop_count >= 20
    assert report.route_count >= 7
    assert report.walking_link_count > 0


def test_delay_predictor_falls_back_to_timetable_buffer_and_ignores_simulated() -> None:
    ctx = IntelligenceContext(
        observations=[
            ObservationRecord("pune", "PMPML_108", None, 300, "observed"),
            ObservationRecord("pune", "PMPML_108", None, 420, "observed"),
            # Simulated records MUST NEVER count as observed predictions
            ObservationRecord("pune", "PMPML_108", None, 900, "simulated"),
            ObservationRecord("pune", "PMPML_108", None, 900, "simulated"),
            ObservationRecord("pune", "PMPML_108", None, 900, "simulated"),
            ObservationRecord("pune", "PMPML_108", None, 900, "simulated"),
        ]
    )
    est = historical_delay_predictor("PMPML_108", ctx)
    assert est.used_statistical_model is False
    assert est.data_quality == DataQuality.SCHEDULED
    assert est.sample_count == 2

    # Once 5 genuine observed records exist, statistical median applies
    for d in (180, 240, 360):
        ctx.observations.append(ObservationRecord("pune", "PMPML_108", None, d, "observed"))
    est_obs = historical_delay_predictor("PMPML_108", ctx)
    assert est_obs.used_statistical_model is True
    assert est_obs.data_quality == DataQuality.OBSERVED
    assert est_obs.expected_delay_sec == 300


def test_multimodal_routing_arrive_by_and_budget_switching() -> None:
    pune = get_transit_registry().get_city("pune")
    assert pune is not None
    router = MultimodalGraphRouter(pune)
    ctx = IntelligenceContext(observations=[])

    journeys, rec_dep, backup = rank_and_enrich_journeys(
        catalog=pune,
        router=router,
        context=ctx,
        origin_label="Kothrud Depot",
        origin_lat=18.5074,
        origin_lon=73.8077,
        dest_label="COEP Technological University",
        dest_lat=18.5293,
        dest_lon=73.8565,
        time_mode="arrive_by",
        target_sec=hhmmss_to_sec("09:30:00"),
        budget_inr=60.0,
        preference=PreferencePriority.RELIABLE,
        accessible_only=False,
        max_walk_m=1200,
        avoid_modes=set(),
    )

    assert len(journeys) >= 1
    assert rec_dep < hhmmss_to_sec("09:30:00")
    assert any(j.estimated_fare_inr <= 60.0 for j in journeys)
    assert any(
        l.mode.value in ("bus", "metro", "rail") for l in journeys[0].legs
    )  # Public-transit-first for daily commuters!
    for j in journeys:
        assert j.monte_carlo_on_time_pct is None  # Sparse observations: never fake confidence
        diff, _ = compute_newcomer_difficulty_index(j, pune)
        assert 1.0 <= diff <= 10.0
    if journeys[0].backup_journey_id:
        assert backup is not None


def test_monte_carlo_requires_observed_samples_and_transfer_check_detects_risk() -> None:
    pune = get_transit_registry().get_city("pune")
    assert pune is not None
    router = MultimodalGraphRouter(pune)
    cand = router.find_shortest_path(
        origin_label="Kothrud Depot",
        origin_lat=18.5074,
        origin_lon=73.8077,
        dest_label="Hinjewadi Phase 2",
        dest_lat=18.5913,
        dest_lon=73.7389,
        departure_sec=hhmmss_to_sec("08:00:00"),
        preference=PreferencePriority.RELIABLE,
        allow_paid_connectors=False,
        allow_direct_road=False,
    )
    assert cand is not None
    mc_sparse, _ = monte_carlo_reliability(cand, None, IntelligenceContext(observations=[]))
    assert mc_sparse is None

    # Massive delay breaks transfer if multi-leg transit exists
    check = check_transfer_feasibility(cand, pune, active_delay_sec=1800)
    if any(l.route_id for l in cand.legs[1:]):
        assert check.at_risk is True


def test_provider_adapters_expose_honest_capabilities() -> None:
    uber_handoff = ADAPTERS["uber"].build_handoff(
        origin_label="Kothrud",
        origin_lat=18.5074,
        origin_lon=73.8077,
        dest_label="COEP",
        dest_lat=18.5293,
        dest_lon=73.8565,
    )
    assert uber_handoff.handoff_type == "deep_link"
    assert uber_handoff.action_url is not None
    assert "m.uber.com" in uber_handoff.action_url
    assert uber_handoff.capabilities.direct_booking_supported is False

    ondc = ADAPTERS["ondc_future"]
    assert ondc.is_enabled is False
    ondc_handoff = ondc.build_handoff(
        origin_label="A",
        origin_lat=18.5,
        origin_lon=73.8,
        dest_label="B",
        dest_lat=18.52,
        dest_lon=73.85,
    )
    assert ondc_handoff.data_quality == DataQuality.UNAVAILABLE


def test_smart_leave_by_increases_buffer_with_higher_target_probability() -> None:
    pune = get_transit_registry().get_city("pune")
    assert pune is not None
    router = MultimodalGraphRouter(pune)
    cand = router.find_shortest_path(
        origin_label="Kothrud Depot",
        origin_lat=18.5074,
        origin_lon=73.8077,
        dest_label="COEP Technological University",
        dest_lat=18.5293,
        dest_lon=73.8565,
        departure_sec=hhmmss_to_sec("08:15:00"),
        preference=PreferencePriority.RELIABLE,
    )
    assert cand is not None
    ctx = IntelligenceContext(observations=[])
    res_80 = smart_leave_by_calculator(
        typical_journey=cand,
        required_arrival_sec=hhmmss_to_sec("09:30:00"),
        desired_probability_pct=80,
        context=ctx,
    )
    res_99 = smart_leave_by_calculator(
        typical_journey=cand,
        required_arrival_sec=hhmmss_to_sec("09:30:00"),
        desired_probability_pct=99,
        context=ctx,
    )
    assert res_80.data_quality == DataQuality.SIMULATED
    assert res_99.reliability_buffer_min >= res_80.reliability_buffer_min
    plans = build_precomputed_plans(cand, None)
    assert [p.plan_label for p in plans] == ["Plan A", "Plan C"]
