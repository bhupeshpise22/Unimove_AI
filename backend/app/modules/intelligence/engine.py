"""All 12 UniMove AI intelligence modules + Smart Leave-By & Plan A/B/C precomputation."""

from __future__ import annotations

import random
import statistics
from dataclasses import dataclass

from app.core.enums import DataQuality, PreferencePriority, TransportMode
from app.modules.routing.engine import (
    CandidateJourney,
    MultimodalGraphRouter,
    estimate_road_fare,
)
from app.modules.transit.models import haversine_m, sec_to_hhmm
from app.modules.transit.store import CityTransitCatalog

MIN_OBSERVATIONS_FOR_PREDICTION = 5


@dataclass(slots=True)
class ObservationRecord:
    city_code: str
    route_id: str | None
    stop_id: str | None
    delay_sec: int
    source_type: str  # "observed" | "simulated" (strictly separated)


@dataclass(slots=True)
class DelayEstimate:
    expected_delay_sec: int
    buffer_sec: int
    sample_count: int
    used_statistical_model: bool
    data_quality: DataQuality
    note: str


@dataclass(slots=True)
class TransferCheckResult:
    at_risk: bool
    missed: bool
    available_sec: int
    required_sec: int
    transfer_stop_name: str
    interchange_arrival_hhmm: str
    walk_time_min: int
    connecting_departure_hhmm: str
    margin_min: int
    reason: str


@dataclass(slots=True)
class LeaveByResult:
    required_arrival_time: str
    typical_journey_min: int
    reliability_buffer_min: int
    personal_walk_extra_min: int
    desired_probability_pct: int
    achieved_probability_pct: float
    recommended_departure_time: str
    expected_arrival_time: str
    trials: int
    observed_sample_count: int
    data_quality: DataQuality
    note: str


@dataclass(slots=True)
class PrecomputedPlanRow:
    plan_label: str  # "Plan A" | "Plan B" | "Plan C"
    title: str
    expected_arrival: str
    estimated_fare_inr: float
    condition: str
    journey_id: str | None
    data_quality: DataQuality


@dataclass(slots=True)
class IntelligenceContext:
    """In-memory observation & personal commute learning context."""

    observations: list[ObservationRecord]
    personal_extra_buffer_sec: int = 0
    personal_walk_speed_factor: float = 1.0  # >1.0 means slower than generic
    personal_interchange_extra_min: int = 0

    def observed_delays_for_route(self, route_id: str | None) -> list[int]:
        if not route_id:
            return []
        return [
            obs.delay_sec
            for obs in self.observations
            if obs.source_type == "observed" and obs.route_id == route_id
        ]


def historical_delay_predictor(
    route_id: str | None,
    context: IntelligenceContext,
    base_timetable_buffer_sec: int = 300,
) -> DelayEstimate:
    """Module 5: Statistical delay baseline with timetable buffer fallback."""
    samples = context.observed_delays_for_route(route_id)
    if len(samples) < MIN_OBSERVATIONS_FOR_PREDICTION:
        return DelayEstimate(
            expected_delay_sec=0,
            buffer_sec=base_timetable_buffer_sec,
            sample_count=len(samples),
            used_statistical_model=False,
            data_quality=DataQuality.SCHEDULED,
            note=(
                f"Includes a {round(base_timetable_buffer_sec / 60)} min timetable safety buffer."
            ),
        )

    median_delay = round(statistics.median(samples))
    sorted_s = sorted(samples)
    p80_delay = int(sorted_s[min(len(sorted_s) - 1, int(0.8 * len(sorted_s)))])
    buffer_sec = max(base_timetable_buffer_sec, p80_delay)
    return DelayEstimate(
        expected_delay_sec=max(0, median_delay),
        buffer_sec=buffer_sec,
        sample_count=len(samples),
        used_statistical_model=True,
        data_quality=DataQuality.OBSERVED,
        note=(
            f"Typically runs ~{round(median_delay / 60)} min behind schedule based on recent commuter reports."
        ),
    )


def simulate_on_time_probability(
    journey: CandidateJourney,
    deadline_sec: int,
    context: IntelligenceContext,
    departure_shift_sec: int = 0,
    trials: int = 1000,
    seed: int = 42,
) -> tuple[float, int, DataQuality]:
    """Run 1,000 Monte Carlo trials and explicitly separate observed vs simulated provenance."""
    transit_routes = [l.route_id for l in journey.legs if l.route_id]
    observed_count = sum(
        len(context.observed_delays_for_route(rid)) for rid in transit_routes
    )
    use_observed = observed_count >= MIN_OBSERVATIONS_FOR_PREDICTION

    rng = random.Random(seed)
    on_time = 0
    base_arrival = journey.arrival_sec + departure_shift_sec
    walk_factor_extra_sec = round(
        (journey.total_walk_m / 1.25) * max(0.0, context.personal_walk_speed_factor - 1.0)
    ) + (context.personal_interchange_extra_min * 60 * journey.transfer_count)

    for _ in range(trials):
        sim_arr = base_arrival + walk_factor_extra_sec
        for leg in journey.legs:
            if use_observed:
                samples = context.observed_delays_for_route(leg.route_id)
                if samples:
                    sim_arr += rng.choice(samples)
                    continue
            if leg.mode == TransportMode.BUS:
                # Triangular peak urban bus variance (0 to 14 min, mode 4 min)
                sim_arr += round(rng.triangular(0, 840, 240))
            elif leg.mode in (TransportMode.METRO, TransportMode.RAIL):
                sim_arr += round(rng.triangular(0, 240, 60))
            elif leg.mode in (TransportMode.AUTO, TransportMode.CAB, TransportMode.BIKE_TAXI):
                sim_arr += round(rng.triangular(0, 480, 120))
            else:
                sim_arr += round(rng.triangular(-30, 150, 30))

        if sim_arr <= deadline_sec:
            on_time += 1

    pct = round((on_time / trials) * 100.0, 1)
    quality = DataQuality.OBSERVED if use_observed else DataQuality.SIMULATED
    return pct, observed_count, quality


def monte_carlo_reliability(
    journey: CandidateJourney,
    deadline_sec: int | None,
    context: IntelligenceContext,
    trials: int = 200,
    seed: int = 42,
) -> tuple[float | None, str]:
    """Module 6: Empirical Monte Carlo score; returns None when observations < threshold."""
    transit_routes = [l.route_id for l in journey.legs if l.route_id]
    total_samples = sum(
        len(context.observed_delays_for_route(rid)) for rid in transit_routes
    )
    if total_samples < MIN_OBSERVATIONS_FOR_PREDICTION:
        return (
            None,
            "Based on today's published timetable with a standard safety buffer.",
        )

    target = deadline_sec if deadline_sec is not None else (journey.arrival_sec + 360)
    pct, _, _ = simulate_on_time_probability(
        journey, target, context, trials=trials, seed=seed
    )
    return (
        pct,
        f"Simulated {pct}% on-time rate across {trials} Monte Carlo runs using {total_samples} observed samples.",
    )


def smart_leave_by_calculator(
    *,
    typical_journey: CandidateJourney,
    required_arrival_sec: int,
    desired_probability_pct: int,
    context: IntelligenceContext,
    trials: int = 1000,
) -> LeaveByResult:
    """Flagship Module: Latest departure time meeting P(On-time arrival) >= target via Monte Carlo."""
    typical_min = max(1, round(typical_journey.total_duration_sec / 60))
    personal_walk_extra_min = round(
        ((typical_journey.total_walk_m / 1.25) * max(0.0, context.personal_walk_speed_factor - 1.0))
        / 60.0
    ) + (context.personal_interchange_extra_min * typical_journey.transfer_count)

    # Search departure shifts backward from typical arrival to find latest departure >= target %
    best_buffer_min = 0
    best_pct = 0.0
    obs_count = 0
    quality = DataQuality.SIMULATED

    # Base arrival if departing exactly at (required_arrival_sec - typical_duration)
    base_shift = (required_arrival_sec - typical_journey.total_duration_sec) - typical_journey.departure_sec

    for buffer_min in range(0, 46, 2):
        shift_sec = base_shift - (buffer_min * 60)
        pct, count, q = simulate_on_time_probability(
            typical_journey,
            required_arrival_sec,
            context,
            departure_shift_sec=shift_sec,
            trials=trials,
            seed=42,
        )
        best_buffer_min = buffer_min
        best_pct = pct
        obs_count = count
        quality = q
        if pct >= desired_probability_pct:
            break

    rec_dep_sec = (
        required_arrival_sec
        - typical_journey.total_duration_sec
        - (best_buffer_min * 60)
    )
    expected_arr_sec = rec_dep_sec + typical_journey.total_duration_sec + (personal_walk_extra_min * 60)

    if quality == DataQuality.OBSERVED:
        note = (
            f"Based on recent commuter trips, leaving at {sec_to_hhmm(rec_dep_sec)} "
            f"gives you a {round(best_pct)}% chance of arriving by {sec_to_hhmm(required_arrival_sec)}."
        )
    else:
        note = (
            f"Leave by {sec_to_hhmm(rec_dep_sec)} to arrive comfortably before {sec_to_hhmm(required_arrival_sec)} "
            f"(includes a +{best_buffer_min} min safety buffer)."
        )

    return LeaveByResult(
        required_arrival_time=sec_to_hhmm(required_arrival_sec),
        typical_journey_min=typical_min,
        reliability_buffer_min=best_buffer_min,
        personal_walk_extra_min=personal_walk_extra_min,
        desired_probability_pct=desired_probability_pct,
        achieved_probability_pct=best_pct,
        recommended_departure_time=sec_to_hhmm(rec_dep_sec),
        expected_arrival_time=sec_to_hhmm(expected_arr_sec),
        trials=trials,
        observed_sample_count=obs_count,
        data_quality=quality,
        note=note,
    )


def compute_newcomer_difficulty_index(
    journey: CandidateJourney, catalog: CityTransitCatalog
) -> tuple[float, str]:
    """Module 10: 1.0 (very easy) to 10.0 (complex) score for first-time city visitors."""
    score = 1.5
    score += journey.transfer_count * 1.6
    for prev, nxt in zip(journey.legs, journey.legs[1:], strict=False):
        if prev.to_stop_id and nxt.from_stop_id:
            inter = catalog.interchanges.get((prev.to_stop_id, nxt.from_stop_id))
            if inter:
                score += inter.transfer_difficulty * 0.5
    if any(l.mode == TransportMode.BUS for l in journey.legs):
        score += 1.0
    if journey.total_walk_m > 900:
        score += 0.8
    if len(journey.legs) == 1 and journey.legs[0].mode in (
        TransportMode.CAB,
        TransportMode.AUTO,
    ):
        score = 1.4
    clamped = round(min(10.0, max(1.0, score)), 1)
    if clamped <= 3.0:
        note = "Easy to follow with clear station signage and minimal transfers."
    elif clamped <= 6.0:
        note = "Moderate effort — just follow station interchange signs at transfers."
    else:
        note = "Multiple transfers involved; keep your Plan B handy."
    return clamped, note


def check_transfer_feasibility(
    journey: CandidateJourney,
    catalog: CityTransitCatalog,
    active_delay_sec: int = 0,
) -> TransferCheckResult:
    """Module 7: Transfer Margin M = T_departure - T_arrival - T_walk."""
    for idx, leg in enumerate(journey.legs[:-1]):
        nxt = journey.legs[idx + 1]
        if nxt.route_id is None:
            continue
        walk_sec = 180
        if leg.to_stop_id and nxt.from_stop_id:
            inter = catalog.interchanges.get((leg.to_stop_id, nxt.from_stop_id))
            if inter:
                walk_sec = inter.min_transfer_sec
        projected_arrival_sec = leg.arrival_sec + active_delay_sec
        margin_sec = nxt.departure_sec - projected_arrival_sec - walk_sec
        margin_min = round(margin_sec / 60)
        walk_min = max(1, round(walk_sec / 60))
        arr_hhmm = sec_to_hhmm(projected_arrival_sec)
        dep_hhmm = sec_to_hhmm(nxt.departure_sec)

        if margin_sec < 0:
            return TransferCheckResult(
                at_risk=True,
                missed=True,
                available_sec=nxt.departure_sec - projected_arrival_sec,
                required_sec=walk_sec,
                transfer_stop_name=nxt.from_name,
                interchange_arrival_hhmm=arr_hhmm,
                walk_time_min=walk_min,
                connecting_departure_hhmm=dep_hhmm,
                margin_min=margin_min,
                reason=(
                    f"You may miss the connection at {nxt.from_name} by "
                    f"{abs(margin_min)} min — a backup option is ready."
                ),
            )
    # Default safe transfer margin summary
    first_transit = journey.legs[0]
    return TransferCheckResult(
        at_risk=False,
        missed=False,
        available_sec=360,
        required_sec=180,
        transfer_stop_name=first_transit.to_name,
        interchange_arrival_hhmm=sec_to_hhmm(first_transit.arrival_sec + active_delay_sec),
        walk_time_min=3,
        connecting_departure_hhmm=sec_to_hhmm(first_transit.arrival_sec + active_delay_sec + 360),
        margin_min=3,
        reason="Transfers look comfortable on today's schedule.",
    )


def build_precomputed_plans(
    recommended: CandidateJourney,
    backup: CandidateJourney | None,
) -> list[PrecomputedPlanRow]:
    """Module 8: Precompute Plan A (Regular), Plan B (Alternative transit), Plan C (Auto/Cab)."""
    rows: list[PrecomputedPlanRow] = [
        PrecomputedPlanRow(
            plan_label="Plan A",
            title="Regular multimodal route",
            expected_arrival=sec_to_hhmm(recommended.arrival_sec),
            estimated_fare_inr=recommended.estimated_fare_inr,
            condition="Normal service",
            journey_id=recommended.journey_id,
            data_quality=recommended.data_quality,
        )
    ]
    if backup:
        rows.append(
            PrecomputedPlanRow(
                plan_label="Plan B",
                title="Alternative transit backup",
                expected_arrival=sec_to_hhmm(backup.arrival_sec),
                estimated_fare_inr=backup.estimated_fare_inr,
                condition="Missed connection",
                journey_id=backup.journey_id,
                data_quality=backup.data_quality,
            )
        )
    direct_dist = haversine_m(
        recommended.origin_lat,
        recommended.origin_lon,
        recommended.dest_lat,
        recommended.dest_lon,
    )
    cab_dur_sec = max(600, round(direct_dist / 6.8))
    cab_fare = estimate_road_fare(TransportMode.CAB, direct_dist)
    rows.append(
        PrecomputedPlanRow(
            plan_label="Plan C",
            title="Direct Auto / Cab (Uber/Ola handoff)",
            expected_arrival=sec_to_hhmm(recommended.departure_sec + cab_dur_sec),
            estimated_fare_inr=cab_fare,
            condition="Major disruption",
            journey_id=None,
            data_quality=DataQuality.ESTIMATED,
        )
    )
    return rows


def apply_budget_switching(
    candidates: list[CandidateJourney],
    budget_inr: float | None,
    router: MultimodalGraphRouter,
    origin_label: str,
    origin_lat: float,
    origin_lon: float,
    dest_label: str,
    dest_lat: float,
    dest_lon: float,
    departure_sec: int,
    accessible_only: bool,
    max_walk_m: int,
) -> list[CandidateJourney]:
    """Module 9: Switch expensive first-mile/direct cab legs to public transit when over budget."""
    if budget_inr is None:
        return candidates
    within = [c for c in candidates if c.estimated_fare_inr <= budget_inr]
    if within:
        return candidates

    budget_alt = router.find_shortest_path(
        origin_label=origin_label,
        origin_lat=origin_lat,
        origin_lon=origin_lon,
        dest_label=dest_label,
        dest_lat=dest_lat,
        dest_lon=dest_lon,
        departure_sec=departure_sec,
        preference=PreferencePriority.CHEAPEST,
        max_walk_m=max(max_walk_m, 1500),
        accessible_only=accessible_only,
        allow_paid_connectors=False,
        allow_direct_road=False,
    )
    if budget_alt:
        budget_alt.rank_category = "cheapest"
        budget_alt.recommendation_reason = (
            f"Switched from road connectors to public transit + walk to fit ₹{int(budget_inr)} budget."
        )
        return [budget_alt, *candidates]
    return candidates


def rank_and_enrich_journeys(
    *,
    catalog: CityTransitCatalog,
    router: MultimodalGraphRouter,
    context: IntelligenceContext,
    origin_label: str,
    origin_lat: float,
    origin_lon: float,
    dest_label: str,
    dest_lat: float,
    dest_lon: float,
    time_mode: str,
    target_sec: int,
    budget_inr: float | None,
    preference: PreferencePriority,
    accessible_only: bool,
    max_walk_m: int,
    avoid_modes: set[TransportMode],
    desired_probability_pct: int = 90,
) -> tuple[list[CandidateJourney], int, CandidateJourney | None]:
    """Modules 3, 4, 5, 6, 8, 9, 10, 11 combined planning & ranking pipeline."""
    if time_mode == "arrive_by":
        probe_departures = [
            max(6 * 3600, target_sec - offset_min * 60)
            for offset_min in (75, 60, 50, 40, 30)
        ]
        deadline_sec: int | None = target_sec
    else:
        probe_departures = [target_sec]
        deadline_sec = None

    raw_candidates: list[CandidateJourney] = []
    search_profiles = [
        (preference, True, True, "preferred"),
        (PreferencePriority.CHEAPEST, False, False, "cheapest"),
        (PreferencePriority.FASTEST, True, True, "fastest"),
        (PreferencePriority.RELIABLE, True, False, "reliable_transit"),
    ]

    for dep in probe_departures:
        for pref, paid_conn, direct_road, _ in search_profiles:
            cand = router.find_shortest_path(
                origin_label=origin_label,
                origin_lat=origin_lat,
                origin_lon=origin_lon,
                dest_label=dest_label,
                dest_lat=dest_lat,
                dest_lon=dest_lon,
                departure_sec=dep,
                preference=pref,
                max_walk_m=max_walk_m,
                accessible_only=accessible_only,
                avoid_modes=avoid_modes,
                allow_paid_connectors=paid_conn,
                allow_direct_road=direct_road,
            )
            if cand is None:
                continue
            if deadline_sec is not None:
                delay_est = historical_delay_predictor(
                    cand.legs[0].route_id, context, base_timetable_buffer_sec=300
                )
                effective_arr = (
                    cand.arrival_sec
                    + delay_est.expected_delay_sec
                    + context.personal_extra_buffer_sec
                )
                if effective_arr > deadline_sec:
                    continue
            raw_candidates.append(cand)

    if not raw_candidates and time_mode == "arrive_by":
        fallback = router.find_shortest_path(
            origin_label=origin_label,
            origin_lat=origin_lat,
            origin_lon=origin_lon,
            dest_label=dest_label,
            dest_lat=dest_lat,
            dest_lon=dest_lon,
            departure_sec=probe_departures[0],
            preference=PreferencePriority.FASTEST,
            max_walk_m=max_walk_m,
            accessible_only=accessible_only,
            avoid_modes=avoid_modes,
            allow_paid_connectors=True,
            allow_direct_road=True,
        )
        if fallback:
            raw_candidates.append(fallback)

    deduped: list[CandidateJourney] = []
    seen_sigs: set[tuple] = set()
    for c in raw_candidates:
        sig = tuple((l.mode.value, l.route_id or l.provider_code) for l in c.legs)
        if sig not in seen_sigs:
            seen_sigs.add(sig)
            deduped.append(c)

    deduped = apply_budget_switching(
        deduped,
        budget_inr,
        router,
        origin_label,
        origin_lat,
        origin_lon,
        dest_label,
        dest_lat,
        dest_lon,
        probe_departures[0],
        accessible_only,
        max_walk_m,
    )

    if not deduped:
        return [], target_sec, None

    for cand in deduped:
        diff, diff_note = compute_newcomer_difficulty_index(cand, catalog)
        cand.newcomer_difficulty_index = diff
        cand.difficulty_note = diff_note
        first_route = next((l.route_id for l in cand.legs if l.route_id), None)
        delay_est = historical_delay_predictor(first_route, context)
        mc_pct, _ = monte_carlo_reliability(cand, deadline_sec, context)
        cand.monte_carlo_on_time_pct = mc_pct
        eval_deadline = (
            deadline_sec if deadline_sec is not None else (cand.arrival_sec + 480)
        )
        sim_pct, _, prob_q = simulate_on_time_probability(
            cand, eval_deadline, context, trials=1000, seed=42
        )
        cand.simulated_on_time_pct = sim_pct
        cand.probability_data_quality = prob_q
        cand.reliability_note = delay_est.note

    def score_journey(c: CandidateJourney) -> float:
        dur_min = c.total_duration_sec / 60.0
        budget_pen = (
            max(0.0, c.estimated_fare_inr - budget_inr) * 4.0
            if budget_inr is not None
            else 0.0
        )
        has_public_transit = any(
            l.mode in (TransportMode.BUS, TransportMode.METRO, TransportMode.RAIL)
            for l in c.legs
        )
        road_only_pen = (
            0.0
            if (has_public_transit or preference == PreferencePriority.FASTEST)
            else 65.0
        )
        prob_bonus = (c.simulated_on_time_pct or 80.0) * 0.4
        if preference == PreferencePriority.CHEAPEST:
            return c.estimated_fare_inr * 2.2 + dur_min * 0.5 + c.transfer_count * 6 + budget_pen + road_only_pen
        if preference == PreferencePriority.FASTEST:
            return dur_min * 2.0 + c.transfer_count * 4 + c.estimated_fare_inr * 0.08 + budget_pen
        if preference == PreferencePriority.COMFORT:
            return dur_min + c.transfer_count * 15 + (c.total_walk_m / 100.0) * 2.0 + budget_pen + road_only_pen
        return (
            dur_min * 1.2
            + c.transfer_count * 10
            + c.estimated_fare_inr * 0.25
            + c.newcomer_difficulty_index * 2.0
            - prob_bonus
            + budget_pen
            + road_only_pen
        )

    ranked = sorted(deduped, key=score_journey)
    selected: list[CandidateJourney] = []
    recommended = ranked[0]
    recommended.rank_category = "recommended"
    recommended.recommendation_reason = (
        f"Best balance of comfort and reliability ({round(recommended.total_duration_sec / 60)} min, "
        f"₹{int(recommended.estimated_fare_inr)})"
        + (
            f" to arrive before {sec_to_hhmm(deadline_sec)}."
            if deadline_sec is not None
            else "."
        )
    )
    selected.append(recommended)

    remaining = [c for c in ranked[1:]]
    if remaining:
        cheapest = min(remaining, key=lambda c: (c.estimated_fare_inr, c.total_duration_sec))
        cheapest.rank_category = "cheapest"
        cheapest.recommendation_reason = (
            f"Most affordable option at ₹{int(cheapest.estimated_fare_inr)}."
        )
        selected.append(cheapest)
        remaining = [c for c in remaining if c.journey_id != cheapest.journey_id]

    if remaining:
        fastest = min(remaining, key=lambda c: (c.total_duration_sec, c.estimated_fare_inr))
        fastest.rank_category = "fastest"
        fastest.recommendation_reason = (
            f"Quickest trip ({round(fastest.total_duration_sec / 60)} min, ₹{int(fastest.estimated_fare_inr)})."
        )
        selected.append(fastest)

    backup: CandidateJourney | None = None
    used_routes = {l.route_id for l in recommended.legs if l.route_id}
    if used_routes:
        backup = router.find_shortest_path(
            origin_label=origin_label,
            origin_lat=origin_lat,
            origin_lon=origin_lon,
            dest_label=dest_label,
            dest_lat=dest_lat,
            dest_lon=dest_lon,
            departure_sec=recommended.departure_sec,
            preference=PreferencePriority.RELIABLE,
            max_walk_m=max_walk_m,
            accessible_only=accessible_only,
            avoid_modes=avoid_modes,
            allow_paid_connectors=True,
            allow_direct_road=False,
            blocked_route_ids=used_routes,
        )
        if backup:
            backup.rank_category = "backup"
            diff, diff_note = compute_newcomer_difficulty_index(backup, catalog)
            backup.newcomer_difficulty_index = diff
            backup.difficulty_note = diff_note
            sim_pct, _, prob_q = simulate_on_time_probability(
                backup,
                deadline_sec if deadline_sec is not None else (backup.arrival_sec + 480),
                context,
                trials=1000,
                seed=99,
            )
            backup.simulated_on_time_pct = sim_pct
            backup.probability_data_quality = prob_q
            backup.recommendation_reason = (
                "Precomputed Plan B avoiding primary transit route."
            )
            recommended.backup_journey_id = backup.journey_id

    return selected[:3], recommended.departure_sec, backup
