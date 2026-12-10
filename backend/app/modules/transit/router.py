"""Transit API endpoints: cities, nearby stops, transport hubs, routes, disruptions."""

from fastapi import APIRouter, Query, status

from app.core.exceptions import UniMoveError
from app.modules.transit.models import sec_to_hhmm
from app.modules.transit.store import get_transit_registry

router = APIRouter(tags=["transit"])


@router.get("/cities")
def list_cities() -> dict:
    registry = get_transit_registry()
    return {
        "cities": [
            {
                "code": cat.city.code,
                "name": cat.city.name,
                "country_code": cat.city.country_code,
                "timezone": cat.city.timezone,
                "center_lat": cat.city.center_lat,
                "center_lon": cat.city.center_lon,
                "dataset_version": cat.city.dataset_version,
                "data_quality": cat.city.data_quality,
                "stop_count": len(cat.stops),
                "route_count": len(cat.routes),
            }
            for cat in registry.cities.values()
        ]
    }


@router.get("/stops")
def list_stops(
    city_code: str = Query(default="pune"),
    mode: str | None = Query(default=None),
    q: str | None = Query(default=None),
) -> dict:
    registry = get_transit_registry()
    catalog = registry.get_city(city_code)
    if not catalog:
        raise UniMoveError(
            code="CITY_NOT_FOUND",
            message=f"City '{city_code}' is not configured.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    stops = list(catalog.stops.values())
    if mode:
        stops = [
            s
            for s in stops
            if (mode == "metro" and s.provider_code == "pune_metro")
            or (mode == "bus" and s.provider_code == "pmpml")
            or (mode == "rail" and s.provider_code == "indian_railways")
        ]
    if q:
        needle = q.strip().lower()
        stops = [s for s in stops if needle in s.name.lower() or needle in s.stop_id.lower()]

    return {
        "city_code": catalog.city.code,
        "stops": [
            {
                "stop_id": s.stop_id,
                "provider_code": s.provider_code,
                "name": s.name,
                "stop_type": s.stop_type,
                "lat": s.lat,
                "lon": s.lon,
                "is_accessible": s.is_accessible,
                "amenities": s.amenities,
                "data_quality": s.data_quality,
            }
            for s in stops
        ],
    }


@router.get("/stops/nearby")
def nearby_stops(
    city_code: str = Query(default="pune"),
    lat: float = Query(default=18.5204),
    lon: float = Query(default=73.8567),
    radius_m: int = Query(default=2000, ge=100, le=20000),
) -> dict:
    registry = get_transit_registry()
    catalog = registry.get_city(city_code)
    if not catalog:
        raise UniMoveError(
            code="CITY_NOT_FOUND",
            message=f"City '{city_code}' is not configured.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    nearby = catalog.nearby_stops(lat, lon, radius_m=radius_m)
    return {
        "city_code": catalog.city.code,
        "stops": [
            {
                "stop_id": stop.stop_id,
                "provider_code": stop.provider_code,
                "name": stop.name,
                "stop_type": stop.stop_type,
                "lat": stop.lat,
                "lon": stop.lon,
                "distance_m": dist_m,
                "is_accessible": stop.is_accessible,
                "amenities": stop.amenities,
                "data_quality": stop.data_quality,
            }
            for stop, dist_m in nearby
        ],
    }


@router.get("/stops/{stop_id}/hub")
def stop_hub(stop_id: str, city_code: str = Query(default="pune")) -> dict:
    registry = get_transit_registry()
    catalog = registry.get_city(city_code)
    if not catalog or stop_id not in catalog.stops:
        raise UniMoveError(
            code="STOP_NOT_FOUND",
            message=f"Stop '{stop_id}' not found in '{city_code}'.",
            status_code=status.HTTP_404_NOT_FOUND,
        )

    stop = catalog.stops[stop_id]
    departures = []
    for st in catalog.stop_departures.get(stop_id, [])[:12]:
        route = catalog.routes[st.route_id]
        departures.append(
            {
                "trip_id": st.trip_id,
                "route_id": st.route_id,
                "short_name": route.short_name,
                "mode": route.mode,
                "provider_code": route.provider_code,
                "headsign": st.headsign,
                "departure_time": sec_to_hhmm(st.departure_sec),
                "is_accessible": st.is_accessible,
                "data_quality": route.data_quality,
            }
        )

    interchange_links = []
    for (from_id, to_id), inter in catalog.interchanges.items():
        if from_id == stop_id:
            target = catalog.stops[to_id]
            interchange_links.append(
                {
                    "to_stop_id": to_id,
                    "to_stop_name": target.name,
                    "min_transfer_min": round(inter.min_transfer_sec / 60),
                    "recommended_transfer_min": round(
                        inter.recommended_transfer_sec / 60
                    ),
                    "transfer_difficulty": inter.transfer_difficulty,
                    "is_covered": inter.is_covered,
                    "is_accessible": inter.is_accessible,
                    "signage_notes": inter.signage_notes,
                }
            )

    return {
        "stop": {
            "stop_id": stop.stop_id,
            "provider_code": stop.provider_code,
            "name": stop.name,
            "stop_type": stop.stop_type,
            "lat": stop.lat,
            "lon": stop.lon,
            "is_accessible": stop.is_accessible,
            "amenities": stop.amenities,
            "data_quality": stop.data_quality,
        },
        "departures": departures,
        "interchanges": interchange_links,
        "live_feed_status": "unavailable",
        "live_feed_note": "Showing today's published timetable (live vehicle tracking unavailable).",
    }


@router.get("/routes")
def list_routes(
    city_code: str = Query(default="pune"),
    mode: str | None = Query(default=None),
) -> dict:
    registry = get_transit_registry()
    catalog = registry.get_city(city_code)
    if not catalog:
        raise UniMoveError(
            code="CITY_NOT_FOUND",
            message=f"City '{city_code}' is not configured.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    routes = list(catalog.routes.values())
    if mode:
        routes = [r for r in routes if r.mode.value == mode]
    return {
        "city_code": catalog.city.code,
        "routes": [
            {
                "route_id": r.route_id,
                "provider_code": r.provider_code,
                "short_name": r.short_name,
                "long_name": r.long_name,
                "mode": r.mode,
                "base_fare_inr": r.base_fare_inr,
                "fare_per_km_inr": r.fare_per_km_inr,
                "data_quality": r.data_quality,
            }
            for r in routes
        ],
    }


@router.get("/disruptions")
def list_disruptions(city_code: str = Query(default="pune")) -> dict:
    registry = get_transit_registry()
    catalog = registry.get_city(city_code)
    if not catalog:
        raise UniMoveError(
            code="CITY_NOT_FOUND",
            message=f"City '{city_code}' is not configured.",
            status_code=status.HTTP_404_NOT_FOUND,
        )
    return {
        "city_code": catalog.city.code,
        "disruptions": [
            {
                "disruption_id": d.disruption_id,
                "provider_code": d.provider_code,
                "route_id": d.route_id,
                "stop_id": d.stop_id,
                "severity": d.severity,
                "title": d.title,
                "description": d.description,
                "data_quality": d.data_quality,
                "is_active": d.is_active,
            }
            for d in catalog.disruptions
            if d.is_active
        ],
    }
