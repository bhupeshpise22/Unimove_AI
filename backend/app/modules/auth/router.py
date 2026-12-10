"""Optional authentication, preferences, and privacy deletion endpoints."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time
import uuid
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Header, status
from pydantic import BaseModel, Field

from app.core.config import Settings, get_settings
from app.core.enums import PreferencePriority
from app.core.exceptions import UniMoveError
from app.core.state import (
    UserAccount,
    UserPreferences,
    get_app_store,
    hash_password,
    verify_password,
)

router = APIRouter(tags=["auth-privacy"])


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _unb64url(text: str) -> bytes:
    pad = "=" * (-len(text) % 4)
    return base64.urlsafe_b64decode(text + pad)


def create_token(user_id: str, settings: Settings, ttl_sec: int = 3600 * 12) -> str:
    header = _b64url(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
    payload = _b64url(
        json.dumps({"sub": user_id, "exp": int(time.time()) + ttl_sec}).encode()
    )
    msg = f"{header}.{payload}".encode()
    sig = hmac.new(settings.jwt_secret_key.encode(), msg, hashlib.sha256).digest()
    return f"{header}.{payload}.{_b64url(sig)}"


def decode_token(token: str, settings: Settings) -> str | None:
    try:
        header_b64, payload_b64, sig_b64 = token.split(".")
        msg = f"{header_b64}.{payload_b64}".encode()
        expected = hmac.new(
            settings.jwt_secret_key.encode(), msg, hashlib.sha256
        ).digest()
        if not hmac.compare_digest(_unb64url(sig_b64), expected):
            return None
        payload = json.loads(_unb64url(payload_b64))
        if int(payload["exp"]) < int(time.time()):
            return None
        return str(payload["sub"])
    except (ValueError, KeyError, TypeError, json.JSONDecodeError):
        return None


def get_optional_owner_key(
    settings: Annotated[Settings, Depends(get_settings)],
    authorization: Annotated[str | None, Header()] = None,
) -> str:
    """Return authenticated user_id or 'guest' when unauthenticated."""
    if not authorization or not authorization.lower().startswith("bearer "):
        return "guest"
    token = authorization.split(" ", 1)[1].strip()
    user_id = decode_token(token, settings)
    if user_id and user_id in get_app_store().users_by_id:
        return user_id
    return "guest"


def require_authenticated_user(
    settings: Annotated[Settings, Depends(get_settings)],
    authorization: Annotated[str | None, Header()] = None,
) -> UserAccount:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise UniMoveError(
            code="UNAUTHORIZED",
            message="Authentication token is required.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )
    token = authorization.split(" ", 1)[1].strip()
    user_id = decode_token(token, settings)
    user = get_app_store().users_by_id.get(user_id or "")
    if not user:
        raise UniMoveError(
            code="UNAUTHORIZED",
            message="Invalid or expired token.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )
    return user


class RegisterRequest(BaseModel):
    email: str = Field(min_length=5, max_length=255)
    password: str = Field(min_length=6, max_length=128)
    display_name: str = Field(min_length=2, max_length=100)


class LoginRequest(BaseModel):
    email: str
    password: str


class PreferencesUpdateRequest(BaseModel):
    priority: PreferencePriority = PreferencePriority.RELIABLE
    max_budget_inr: float = Field(default=120.0, ge=0, le=5000)
    max_walk_m: int = Field(default=1200, ge=200, le=5000)
    require_accessible: bool = False
    location_consent: bool = False
    notifications_enabled: bool = True
    personal_walk_speed_factor: float = Field(default=1.25, ge=0.8, le=2.5)
    personal_interchange_extra_min: int = Field(default=2, ge=0, le=15)


@router.post("/auth/register", status_code=status.HTTP_201_CREATED)
def register(
    req: RegisterRequest,
    settings: Annotated[Settings, Depends(get_settings)],
) -> dict:
    store = get_app_store()
    email = req.email.strip().lower()
    if email in store.users_by_email:
        raise UniMoveError(
            code="EMAIL_EXISTS",
            message="An account with this email already exists.",
            status_code=status.HTTP_409_CONFLICT,
        )
    pw_hash, salt = hash_password(req.password)
    user = UserAccount(
        user_id=str(uuid.uuid4()),
        email=email,
        password_hash=pw_hash,
        salt=salt,
        display_name=req.display_name.strip(),
        created_at=datetime.now(UTC).isoformat(),
    )
    store.users_by_email[email] = user
    store.users_by_id[user.user_id] = user
    store.preferences[user.user_id] = UserPreferences()
    token = create_token(user.user_id, settings)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "user_id": user.user_id,
            "email": user.email,
            "display_name": user.display_name,
        },
    }


@router.post("/auth/login")
def login(
    req: LoginRequest,
    settings: Annotated[Settings, Depends(get_settings)],
) -> dict:
    store = get_app_store()
    user = store.users_by_email.get(req.email.strip().lower())
    if not user or not verify_password(req.password, user.password_hash, user.salt):
        raise UniMoveError(
            code="INVALID_CREDENTIALS",
            message="Incorrect email or password.",
            status_code=status.HTTP_401_UNAUTHORIZED,
        )
    token = create_token(user.user_id, settings)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "user_id": user.user_id,
            "email": user.email,
            "display_name": user.display_name,
        },
    }


@router.get("/users/me")
def get_me(owner_key: Annotated[str, Depends(get_optional_owner_key)]) -> dict:
    store = get_app_store()
    if owner_key == "guest":
        return {
            "mode": "guest",
            "user_id": None,
            "display_name": "Guest Commuter",
            "email": None,
            "precise_location_history_retained": False,
        }
    user = store.users_by_id[owner_key]
    return {
        "mode": "authenticated",
        "user_id": user.user_id,
        "display_name": user.display_name,
        "email": user.email,
        "precise_location_history_retained": False,
    }


@router.delete("/users/me/commute-history")
def delete_commute_history(
    owner_key: Annotated[str, Depends(get_optional_owner_key)],
) -> dict:
    store = get_app_store()
    before_logs = len(store.commute_logs)
    store.commute_logs = [
        log for log in store.commute_logs if log.owner_key != owner_key
    ]
    deleted_logs = before_logs - len(store.commute_logs)
    store.intelligence.personal_extra_buffer_sec = 0
    return {
        "status": "deleted",
        "owner_key": owner_key,
        "deleted_logs": deleted_logs,
    }


@router.delete("/users/me")
def delete_account(
    user: Annotated[UserAccount, Depends(require_authenticated_user)],
) -> dict:
    store = get_app_store()
    uid = user.user_id
    store.users_by_id.pop(uid, None)
    store.users_by_email.pop(user.email, None)
    store.preferences.pop(uid, None)
    store.commutes = {
        k: v for k, v in store.commutes.items() if v.owner_key != uid
    }
    store.commute_logs = [l for l in store.commute_logs if l.owner_key != uid]
    store.notifications = [n for n in store.notifications if n.owner_key != uid]
    return {"status": "account_deleted", "user_id": uid}


@router.get("/preferences")
def get_preferences(
    owner_key: Annotated[str, Depends(get_optional_owner_key)],
) -> dict:
    store = get_app_store()
    prefs = store.preferences.setdefault(owner_key, UserPreferences())
    return {
        "priority": prefs.priority,
        "max_budget_inr": prefs.max_budget_inr,
        "max_walk_m": prefs.max_walk_m,
        "require_accessible": prefs.require_accessible,
        "location_consent": prefs.location_consent,
        "notifications_enabled": prefs.notifications_enabled,
        "personal_walk_speed_factor": prefs.personal_walk_speed_factor,
        "personal_interchange_extra_min": prefs.personal_interchange_extra_min,
    }


@router.put("/preferences")
def update_preferences(
    req: PreferencesUpdateRequest,
    owner_key: Annotated[str, Depends(get_optional_owner_key)],
) -> dict:
    store = get_app_store()
    prefs = UserPreferences(
        priority=req.priority,
        max_budget_inr=req.max_budget_inr,
        max_walk_m=req.max_walk_m,
        require_accessible=req.require_accessible,
        location_consent=req.location_consent,
        notifications_enabled=req.notifications_enabled,
        personal_walk_speed_factor=req.personal_walk_speed_factor,
        personal_interchange_extra_min=req.personal_interchange_extra_min,
    )
    store.preferences[owner_key] = prefs
    store.intelligence.personal_walk_speed_factor = req.personal_walk_speed_factor
    store.intelligence.personal_interchange_extra_min = req.personal_interchange_extra_min
    return {
        "priority": prefs.priority,
        "max_budget_inr": prefs.max_budget_inr,
        "max_walk_m": prefs.max_walk_m,
        "require_accessible": prefs.require_accessible,
        "location_consent": prefs.location_consent,
        "notifications_enabled": prefs.notifications_enabled,
        "personal_walk_speed_factor": prefs.personal_walk_speed_factor,
        "personal_interchange_extra_min": prefs.personal_interchange_extra_min,
    }
