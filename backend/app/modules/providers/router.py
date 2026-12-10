"""Provider adapters with explicit capabilities and safe handoffs."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from urllib.parse import quote_plus

from fastapi import APIRouter, status
from pydantic import BaseModel, Field

from app.core.enums import DataQuality
from app.core.exceptions import UniMoveError

router = APIRouter(tags=["providers"])


@dataclass(frozen=True, slots=True)
class ProviderCapabilities:
    deep_link: bool
    schedule_support: bool
    live_status: bool
    fare_estimate: bool
    direct_booking_supported: bool = False  # Always False: no unauthorized booking


@dataclass(frozen=True, slots=True)
class HandoffPayload:
    provider_code: str
    provider_name: str
    handoff_type: str  # "deep_link" | "web_handoff" | "unavailable"
    action_url: str | None
    copyable_summary: str
    instructions: str
    capabilities: ProviderCapabilities
    data_quality: DataQuality


class ProviderAdapter(ABC):
    code: str
    name: str
    mode: str
    is_enabled: bool = True
    capabilities: ProviderCapabilities

    @abstractmethod
    def build_handoff(
        self,
        *,
        origin_label: str,
        origin_lat: float,
        origin_lon: float,
        dest_label: str,
        dest_lat: float,
        dest_lon: float,
    ) -> HandoffPayload:
        """Create a compliant external handoff or copyable instruction."""


class UberAdapter(ProviderAdapter):
    code = "uber"
    name = "Uber"
    mode = "cab_auto"
    capabilities = ProviderCapabilities(
        deep_link=True, schedule_support=False, live_status=False, fare_estimate=True
    )

    def build_handoff(
        self,
        *,
        origin_label: str,
        origin_lat: float,
        origin_lon: float,
        dest_label: str,
        dest_lat: float,
        dest_lon: float,
    ) -> HandoffPayload:
        url = (
            "https://m.uber.com/ul/?action=setPickup"
            f"&pickup[latitude]={origin_lat:.6f}"
            f"&pickup[longitude]={origin_lon:.6f}"
            f"&pickup[nickname]={quote_plus(origin_label)}"
            f"&dropoff[latitude]={dest_lat:.6f}"
            f"&dropoff[longitude]={dest_lon:.6f}"
            f"&dropoff[nickname]={quote_plus(dest_label)}"
        )
        return HandoffPayload(
            provider_code=self.code,
            provider_name=self.name,
            handoff_type="deep_link",
            action_url=url,
            copyable_summary=f"Pickup: {origin_label} -> Drop: {dest_label}",
            instructions="Opens the official Uber universal link with pickup and destination prefilled.",
            capabilities=self.capabilities,
            data_quality=DataQuality.ESTIMATED,
        )


class SafeWebHandoffAdapter(ProviderAdapter):
    """Compliant app/web handoff + copyable trip details for providers without public deep-link APIs."""

    def __init__(
        self,
        *,
        code: str,
        name: str,
        mode: str,
        web_url: str,
        instructions: str,
        capabilities: ProviderCapabilities,
        data_quality: DataQuality = DataQuality.SCHEDULED,
    ) -> None:
        self.code = code
        self.name = name
        self.mode = mode
        self.web_url = web_url
        self.instructions = instructions
        self.capabilities = capabilities
        self.data_quality = data_quality

    def build_handoff(
        self,
        *,
        origin_label: str,
        origin_lat: float,
        origin_lon: float,
        dest_label: str,
        dest_lat: float,
        dest_lon: float,
    ) -> HandoffPayload:
        summary = (
            f"{self.name} | From: {origin_label} ({origin_lat:.4f}, {origin_lon:.4f}) "
            f"-> To: {dest_label} ({dest_lat:.4f}, {dest_lon:.4f})"
        )
        return HandoffPayload(
            provider_code=self.code,
            provider_name=self.name,
            handoff_type="web_handoff",
            action_url=self.web_url,
            copyable_summary=summary,
            instructions=self.instructions,
            capabilities=self.capabilities,
            data_quality=self.data_quality,
        )


class ONDCFutureAdapter(ProviderAdapter):
    code = "ondc_future"
    name = "ONDC Mobility (Future)"
    mode = "multimodal"
    is_enabled = False
    capabilities = ProviderCapabilities(
        deep_link=False, schedule_support=False, live_status=False, fare_estimate=False
    )

    def build_handoff(
        self,
        *,
        origin_label: str,
        origin_lat: float,
        origin_lon: float,
        dest_label: str,
        dest_lat: float,
        dest_lon: float,
    ) -> HandoffPayload:
        return HandoffPayload(
            provider_code=self.code,
            provider_name=self.name,
            handoff_type="unavailable",
            action_url=None,
            copyable_summary=f"From: {origin_label} -> To: {dest_label}",
            instructions="ONDC Beckn buyer-app integration slot reserved for future onboarded credentials.",
            capabilities=self.capabilities,
            data_quality=DataQuality.UNAVAILABLE,
        )


ADAPTERS: dict[str, ProviderAdapter] = {
    "pmpml": SafeWebHandoffAdapter(
        code="pmpml",
        name="PMPML",
        mode="bus",
        web_url="https://pmpml.org/",
        instructions="Open PMPML portal or Apli PMPML app and paste the stop details for ticket/pass.",
        capabilities=ProviderCapabilities(
            deep_link=False, schedule_support=True, live_status=False, fare_estimate=True
        ),
    ),
    "pune_metro": SafeWebHandoffAdapter(
        code="pune_metro",
        name="Pune Metro",
        mode="metro",
        web_url="https://www.punemetrorail.org/",
        instructions="Open official Pune Metro site/app for QR ticket purchase with copied station pair.",
        capabilities=ProviderCapabilities(
            deep_link=False, schedule_support=True, live_status=False, fare_estimate=True
        ),
    ),
    "indian_railways": SafeWebHandoffAdapter(
        code="indian_railways",
        name="Indian Railways",
        mode="rail",
        web_url="https://enquiry.indianrail.gov.in/",
        instructions="Check official NTES live train status or UTS unreserved ticket on mobile.",
        capabilities=ProviderCapabilities(
            deep_link=False, schedule_support=True, live_status=False, fare_estimate=True
        ),
    ),
    "irctc_railone": SafeWebHandoffAdapter(
        code="irctc_railone",
        name="IRCTC / RailOne",
        mode="rail",
        web_url="https://www.irctc.co.in/",
        instructions="Opens official IRCTC portal; paste station names for reserved/suburban booking.",
        capabilities=ProviderCapabilities(
            deep_link=False, schedule_support=False, live_status=False, fare_estimate=False
        ),
    ),
    "uber": UberAdapter(),
    "ola": SafeWebHandoffAdapter(
        code="ola",
        name="Ola",
        mode="cab_auto",
        web_url="https://book.olacabs.com/",
        instructions="Opens Ola web booking; copy and paste the pickup/drop text safely.",
        capabilities=ProviderCapabilities(
            deep_link=False, schedule_support=False, live_status=False, fare_estimate=True
        ),
        data_quality=DataQuality.ESTIMATED,
    ),
    "rapido": SafeWebHandoffAdapter(
        code="rapido",
        name="Rapido",
        mode="bike_taxi",
        web_url="https://www.rapido.bike/",
        instructions="Opens Rapido portal; use copied pickup and destination details in the Rapido app.",
        capabilities=ProviderCapabilities(
            deep_link=False, schedule_support=False, live_status=False, fare_estimate=True
        ),
        data_quality=DataQuality.ESTIMATED,
    ),
    "ondc_future": ONDCFutureAdapter(),
}


class HandoffRequest(BaseModel):
    origin_label: str = Field(min_length=1, max_length=200)
    origin_lat: float = Field(default=18.5074, ge=-90, le=90)
    origin_lon: float = Field(default=73.8077, ge=-180, le=180)
    dest_label: str = Field(min_length=1, max_length=200)
    dest_lat: float = Field(default=18.5293, ge=-90, le=90)
    dest_lon: float = Field(default=73.8565, ge=-180, le=180)


@router.get("/providers")
def list_providers() -> dict:
    return {
        "providers": [
            {
                "code": adapter.code,
                "name": adapter.name,
                "mode": adapter.mode,
                "is_enabled": adapter.is_enabled,
                "capabilities": {
                    "deep_link": adapter.capabilities.deep_link,
                    "schedule_support": adapter.capabilities.schedule_support,
                    "live_status": adapter.capabilities.live_status,
                    "fare_estimate": adapter.capabilities.fare_estimate,
                    "direct_booking_supported": adapter.capabilities.direct_booking_supported,
                },
            }
            for adapter in ADAPTERS.values()
        ]
    }


@router.post("/providers/{provider_code}/handoff")
def build_provider_handoff(provider_code: str, req: HandoffRequest) -> dict:
    adapter = ADAPTERS.get(provider_code)
    if not adapter:
        raise UniMoveError(
            code="PROVIDER_NOT_FOUND",
            message=f"Provider '{provider_code}' is not registered.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    payload = adapter.build_handoff(
        origin_label=req.origin_label,
        origin_lat=req.origin_lat,
        origin_lon=req.origin_lon,
        dest_label=req.dest_label,
        dest_lat=req.dest_lat,
        dest_lon=req.dest_lon,
    )
    return {
        "provider_code": payload.provider_code,
        "provider_name": payload.provider_name,
        "handoff_type": payload.handoff_type,
        "action_url": payload.action_url,
        "copyable_summary": payload.copyable_summary,
        "instructions": payload.instructions,
        "data_quality": payload.data_quality,
        "capabilities": {
            "deep_link": payload.capabilities.deep_link,
            "schedule_support": payload.capabilities.schedule_support,
            "live_status": payload.capabilities.live_status,
            "fare_estimate": payload.capabilities.fare_estimate,
            "direct_booking_supported": payload.capabilities.direct_booking_supported,
        },
    }
