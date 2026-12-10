"""Root v1 API router aggregating all modular UniMove AI endpoints."""

from fastapi import APIRouter

from app.api.v1.health import router as health_router
from app.modules.active_journey.router import router as active_journey_router
from app.modules.analytics.router import router as analytics_router
from app.modules.auth.router import router as auth_router
from app.modules.commutes.router import router as commutes_router
from app.modules.providers.router import router as providers_router
from app.modules.routing.router import router as routing_router
from app.modules.transit.router import router as transit_router

api_v1_router = APIRouter()
api_v1_router.include_router(health_router)
api_v1_router.include_router(transit_router)
api_v1_router.include_router(routing_router)
api_v1_router.include_router(active_journey_router)
api_v1_router.include_router(providers_router)
api_v1_router.include_router(auth_router)
api_v1_router.include_router(commutes_router)
api_v1_router.include_router(analytics_router)
