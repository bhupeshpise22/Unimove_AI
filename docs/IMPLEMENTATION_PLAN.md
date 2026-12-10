# UniMove AI — Implementation Plan, Task Checklist & Acceptance Criteria

## 0. Repository Inspection & Environment Status

### Inspected Workspace (`c:\Users\bhupe\OneDrive\Desktop\BE project`)
- **Existing Code (before Phase 1):** None. Only two UI/design reference images:
  - `WhatsApp Image 2026-12-10 at 10.44.51 PM.jpeg` — UniMove AI color palette (`#2563EB` Primary, `#0F172A` Dark, `#10B981` Success, `#F59E0B` Warning, `#F8FAFC` Surface) and component styling.
  - `WhatsApp Image 2026-12-10 at 10.45.07 PM.jpeg` — Wireframes for `01 Home dashboard`, `02 Journey planner`, `03 Route comparison`, and `04 Active journey`.

### Environment Check (Windows)
- **Available:** Python `3.14.2` (`pip 25.3`), Node.js `v24.16.0` (`npm 11.13.0`), Git `2.55.0.windows.3`, Java JDK, Chocolatey, `winget`.
- **Client Pivot (User Requested):** Replaced Android/Flutter mobile target with a **mobile-first responsive Web App (`web/`)** to demonstrate all features cleanly on desktop and mobile browsers without requiring Flutter/Android SDKs.
- **Database Deferral (User Requested):** Implemented all application phases (Phases 1–10) using verified Pune CSV pilot datasets (`backend/data/pune/`) and an in-memory stateful repository so the platform runs immediately without requiring a PostgreSQL/PostGIS server. PostgreSQL/PostGIS schema design remains documented in `docs/DATABASE_DESIGN.md` for future persistence activation.

---

## Phased Execution Plan & Checklists

### Phase 1: Project Foundation and Design System
- **Checklist:**
  - [x] Initialize `backend/` FastAPI app with `/api/v1/health`, Pydantic settings, CORS, structured error handler, and pytest setup.
  - [x] Initialize `web/` React + TypeScript + Vite + Tailwind app with `react-router-dom`, `lucide-react`, `leaflet`, and `vitest`.
  - [x] Implement Light & Dark design system tokens (`#2563EB`, `#0F172A`, `#10B981`, `#F59E0B`, `#F8FAFC`, `#EF4444`) and mobile-first shell.
  - [x] Build shared components (transport mode icons, `DataQualityBadge`, loading/empty/error views, `UnimoveCard`).

### Phase 2: Web App Screens and Navigation (All 18 Views)
- **Checklist:**
  - [x] Configure routes for Home, Explore, Commutes, Insights + all secondary flows.
  - [x] Build Onboarding, Optional Auth, Home Dashboard, Destination Search, Map Exploration, Journey Preferences, Route Comparison, Journey Details, Active Journey, Transfer Recovery, Transport Hub, Booking Assistance, Saved Commutes, Notifications, Monthly Insights, Passenger Reporting, Profile, Settings.
  - [x] Wire typed domain models and repository interfaces cleanly separated from UI components.

### Phase 3: Transit Dataset (Database Deferred per Request)
- **Checklist:**
  - [ ] Implement live PostgreSQL + PostGIS SQLAlchemy models & Alembic migrations *(intentionally deferred — running via verified CSV + in-memory repository per user request)*.
  - [x] Curate verified Pune pilot dataset (stops, routes, trips, stop_times, interchanges, disruptions) with documented provenance manifest.
  - [x] Build CSV ingestion pipeline + data quality validator + Haversine walking-link generator.
  - [x] Build `/admin` web UI for dataset inspection, re-import, and replay scenarios.

### Phase 4: Multimodal Routing
- **Checklist:**
  - [x] Implement city-scoped graph builder (transit edges + walking links + interchange transfer buffers).
  - [x] Implement time-dependent Dijkstra supporting `depart_now`, `depart_later`, and `arrive_by` queries.
  - [x] Generate up to 3 distinct multimodal combinations (`Recommended`, `Cheapest`, `Fastest`) with walk distance, fare, and transfer details.
  - [x] Expose `POST /api/v1/journeys/plan` and `GET /api/v1/journeys/{id}` and connect Web Journey Planner, Leaflet polyline map, and Route Comparison screens.

### Phase 5: Transport Provider Integration
- **Checklist:**
  - [x] Define `ProviderAdapter` abstract base class exposing `capabilities` (`deep_link`, `schedule_support`, `live_status`, `fare_estimate`).
  - [x] Implement official Uber deep-link builder.
  - [x] Implement safe web/app handoffs + copyable origin/destination summary for PMPML, Pune Metro, Indian Railways, IRCTC/RailOne, Ola, Rapido.
  - [x] Add stubbed ONDC adapter schema clearly marked `unavailable`.
  - [x] Connect Web Booking Assistance screen (`POST /api/v1/providers/{code}/handoff`).

### Phase 6: Journey Intelligence
- **Checklist:**
  - [x] Multi-criteria journey ranking, deadline-aware departure optimization, historical delay predictor (with timetable buffer fallback), Monte Carlo reliability simulation, transfer feasibility checker, automatic backup journey (`Plan B`), budget-aware switching, Newcomer Difficulty Index, personal commute learning, and monthly travel analytics.

### Phase 7: Active Journey and Recovery
- **Checklist:**
  - [x] Implement backend & Web 10-state machine (`planned`, `walking`, `waiting`, `onboard`, `transferring`, `disrupted`, `replanning`, `completed`, `paused`, `cancelled`).
  - [x] Integrate browser Geolocation (consent-gated) and manual stop check-in fallback.
  - [x] Implement transfer feasibility monitoring, recovery route comparison (extra fare, extra duration, new ETA), and explicit user confirmation before switching.

### Phase 8: Saved Commutes, Offline Cache & Analytics
- **Checklist:**
  - [x] Implement optional auth, saved commutes, daily advice, trip logging, personal commute learning, and monthly analytics.
  - [x] Implement browser offline caching (`localStorage`) with `"Last updated"` offline banner and privacy deletion endpoints (`DELETE /api/v1/users/me/commute-history`, `DELETE /api/v1/users/me`).

### Phase 9: Testing and Evaluation
- **Checklist:**
  - [x] Backend unit & API integration tests (`pytest`: 14 passed) and `ruff` linting.
  - [x] Web unit & flow tests (`vitest`: 5 passed) and TypeScript/Vite build verification.

### Phase 10: Deployment
- **Checklist:**
  - [x] Provide multi-stage `Dockerfile` and configure FastAPI static serving of `web/dist` alongside `/api/v1` and `/admin`.
  - [x] Document local & container runbooks in `README.md`.
