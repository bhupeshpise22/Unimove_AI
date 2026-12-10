"""Shared in-memory application state repository (database-free runtime mode)."""

from __future__ import annotations

import hashlib
import hmac
import secrets
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime

from app.core.enums import DataQuality, JourneyState, PreferencePriority
from app.modules.intelligence.engine import IntelligenceContext, ObservationRecord
from app.modules.routing.engine import CandidateJourney


@dataclass(slots=True)
class UserAccount:
    user_id: str
    email: str
    password_hash: str
    salt: str
    display_name: str
    created_at: str


@dataclass(slots=True)
class UserPreferences:
    priority: PreferencePriority = PreferencePriority.RELIABLE
    max_budget_inr: float = 120.0
    max_walk_m: int = 1200
    require_accessible: bool = False
    location_consent: bool = False
    notifications_enabled: bool = True
    personal_walk_speed_factor: float = 1.25  # +25% vs generic
    personal_interchange_extra_min: int = 2


@dataclass(slots=True)
class SavedCommute:
    commute_id: str
    owner_key: str
    label: str
    origin_name: str
    origin_lat: float
    origin_lon: float
    dest_name: str
    dest_lat: float
    dest_lon: float
    weekdays: list[int]
    arrival_deadline_hhmm: str
    max_budget_inr: float
    preference: PreferencePriority
    reminder_minutes_before: int = 15


@dataclass(slots=True)
class CommuteLog:
    log_id: str
    commute_id: str
    owner_key: str
    weekday: str  # "Mon" | "Tue" | "Wed" | "Thu" | "Fri" | "Sat" | "Sun"
    actual_duration_min: int
    actual_fare_inr: float
    primary_mode: str
    on_time: bool
    missed_connection: bool
    logged_at: str


@dataclass(slots=True)
class ActiveJourneyRecord:
    journey_id: str
    state: JourneyState
    current_leg_index: int
    simulated_delay_sec: int = 0
    history: list[dict] = field(default_factory=list)


@dataclass(slots=True)
class PassengerReport:
    report_id: str
    city_code: str
    category: str
    route_id: str | None
    stop_id: str | None
    delay_minutes: int | None
    crowding_level: str | None
    note: str
    created_at: str


@dataclass(slots=True)
class NotificationItem:
    notification_id: str
    owner_key: str
    category: str
    title: str
    body: str
    is_read: bool
    created_at: str


def hash_password(password: str, salt: str | None = None) -> tuple[str, str]:
    s = salt or secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), s.encode("utf-8"), 100_000
    )
    return dk.hex(), s


def verify_password(password: str, expected_hash: str, salt: str) -> bool:
    computed, _ = hash_password(password, salt)
    return hmac.compare_digest(computed, expected_hash)


class AppStateStore:
    """In-memory runtime store replacing PostgreSQL when running in database-free mode."""

    def __init__(self) -> None:
        self.journeys: dict[str, CandidateJourney] = {}
        self.backup_journeys: dict[str, CandidateJourney] = {}
        self.active_journeys: dict[str, ActiveJourneyRecord] = {}
        self.users_by_email: dict[str, UserAccount] = {}
        self.users_by_id: dict[str, UserAccount] = {}
        self.preferences: dict[str, UserPreferences] = {"guest": UserPreferences()}
        self.commutes: dict[str, SavedCommute] = {}
        self.commute_logs: list[CommuteLog] = []
        self.reports: list[PassengerReport] = []
        self.notifications: list[NotificationItem] = []
        self.intelligence = IntelligenceContext(
            observations=[],
            personal_walk_speed_factor=1.25,
            personal_interchange_extra_min=2,
        )
        self._seed_demo_commute()

    def _seed_demo_commute(self) -> None:
        now = datetime.now(UTC).isoformat()
        cid = "commute-home-college"
        self.commutes[cid] = SavedCommute(
            commute_id=cid,
            owner_key="guest",
            label="Home → College",
            origin_name="Kothrud Depot",
            origin_lat=18.5074,
            origin_lon=73.8077,
            dest_name="COEP Technological University",
            dest_lat=18.5293,
            dest_lon=73.8565,
            weekdays=[1, 2, 3, 4, 5],
            arrival_deadline_hhmm="09:30",
            max_budget_inr=100.0,
            preference=PreferencePriority.RELIABLE,
            reminder_minutes_before=15,
        )
        # Seed Mon-Fri weekday logs for Personal Commute Learning & Monthly Analytics
        seed_logs = [
            ("Mon", 50, 65.0, "metro", True, False),
            ("Tue", 46, 65.0, "metro", True, False),
            ("Wed", 52, 45.0, "bus", True, False),
            ("Thu", 48, 65.0, "metro", True, False),
            ("Fri", 64, 85.0, "bus", False, True),
            ("Mon", 49, 65.0, "metro", True, False),
            ("Tue", 45, 65.0, "metro", True, False),
            ("Wed", 54, 45.0, "bus", True, False),
            ("Thu", 50, 65.0, "metro", True, False),
            ("Fri", 62, 85.0, "bus", False, True),
        ]
        for day, dur, fare, mode, on_time, missed in seed_logs:
            self.commute_logs.append(
                CommuteLog(
                    log_id=str(uuid.uuid4()),
                    commute_id=cid,
                    owner_key="guest",
                    weekday=day,
                    actual_duration_min=dur,
                    actual_fare_inr=fare,
                    primary_mode=mode,
                    on_time=on_time,
                    missed_connection=missed,
                    logged_at=now,
                )
            )
        self.notifications.append(
            NotificationItem(
                notification_id=str(uuid.uuid4()),
                owner_key="guest",
                category="departure_reminder",
                title="Home → College reminder",
                body="Leave by 08:12 AM to hit 90%+ arrival reliability before 09:30 AM.",
                is_read=False,
                created_at=now,
            )
        )
        # Seed 2 observed delays on PMPML_108 (<5 so statistical fallback stays visible!)
        self.intelligence.observations.extend(
            [
                ObservationRecord("pune", "PMPML_108", "SHIVJ_B", 240, "observed"),
                ObservationRecord("pune", "PMPML_108", "SHIVJ_B", 360, "observed"),
            ]
        )

    def add_simulated_delay(self, route_id: str, delay_sec: int) -> None:
        """Strictly tag simulated observations as 'simulated' (never mixed with 'observed')."""
        self.intelligence.observations.append(
            ObservationRecord(
                city_code="pune",
                route_id=route_id,
                stop_id=None,
                delay_sec=delay_sec,
                source_type=DataQuality.SIMULATED.value,
            )
        )


_store: AppStateStore | None = None


def get_app_store() -> AppStateStore:
    global _store
    if _store is None:
        _store = AppStateStore()
    return _store


def reset_app_store() -> AppStateStore:
    global _store
    _store = AppStateStore()
    return _store
