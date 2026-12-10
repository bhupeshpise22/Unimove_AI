# UniMove AI — System Architecture & Design Specification

## 1. Product Vision & Scope

**UniMove AI** is a multimodal urban mobility intelligence platform built to help daily commuters and first-time city visitors complete public-transport-first journeys reliably, affordably, and conveniently.

- **Delivery Target:** Mobile-first responsive **Web Application** (`web/`) demonstrating all features seamlessly on desktop and mobile viewports, powered by a **FastAPI** backend (`backend/`).
- **Pilot City:** Pune, India (`city_code: "pune"`).
- **Multi-City Architecture:** All transit stops, routes, schedules, fares, provider adapters, walking/interchange graphs, and disruptions are partitioned by `city_id`. Onboarding a new metropolitan city requires importing city datasets and enabling city-scoped provider configurations—without rewriting routing, intelligence, or UI core modules.
- **Guest-First Planning:** One-time journey planning, route comparison, map exploration, provider handoffs, and active journey tracking work **without requiring account creation**. Optional authentication enables synced saved commutes, preferences, and monthly insights.

---

## 2. High-Level System Architecture

```mermaid
flowchart TD
    subgraph WebApp["Mobile-First Web App (React + TypeScript + Vite + Tailwind + Leaflet)"]
        UI["Presentation Layer (18 Screens, Mobile Bottom-Nav Shell)"]
        Dom["Domain Layer (Typed Models, Repository Contracts, Use Cases)"]
        Data["Data Layer (Typed Fetch Client, Offline Cache, Geolocation, Notifications)"]
        UI --> Dom
        Data --> Dom
    end

    subgraph Backend["FastAPI Modular Monolith (/api/v1 & /admin)"]
        API["FastAPI Routers & Pydantic Schemas"]
        Auth["Auth & Privacy Consent"]
        Transit["Transit & GTFS/CSV Ingestion"]
        Routing["Time-Dependent Multimodal Dijkstra Engine"]
        Intel["Intelligence Engine (12 Modules)"]
        Active["Active Journey State Machine & Recovery"]
        Adapters["Modular Provider Adapters (PMPML, Metro, Rail, Uber, Ola, Rapido, ONDC)"]
        Admin["Admin Web UI (Dataset Import, Quality & Replay)"]
        API --> Auth & Transit & Routing & Intel & Active & Adapters
        Admin --> Transit & Intel
    end

    subgraph Storage["PostgreSQL + PostGIS"]
        PG[("Relational & Spatial Tables (cities, stops, stop_times, journeys, observations, ...)")]
    end

    subgraph External["Supported External Handoffs"]
        Uber["Uber Deep Link"]
        WebHandoff["Safe App/Web Handoff + Copyable Details (PMPML, Metro, RailOne/IRCTC, Ola, Rapido)"]
    end

    Data -- "HTTPS REST (JSON)" --> API
    Transit & Routing & Intel & Active & Auth --> PG
    UI -- "External Link / Clipboard" --> Uber & WebHandoff
```

---

## 3. Repository & Directory Structure (Target Layout)

```text
unimove-ai/ (workspace root)
├── docs/
│   ├── ARCHITECTURE.md
│   ├── DATABASE_DESIGN.md
│   ├── API_CONTRACTS.md
│   └── IMPLEMENTATION_PLAN.md
├── backend/
│   ├── pyproject.toml
│   ├── alembic.ini
│   ├── alembic/versions/
│   ├── data/pune/                  # Verified pilot GTFS/CSV datasets & manifest
│   ├── app/
│   │   ├── main.py
│   │   ├── core/                   # config, security, database, logging, exceptions
│   │   ├── models/                 # SQLAlchemy 2.0 + GeoAlchemy2 ORM models
│   │   ├── schemas/                # Pydantic v2 request/response contracts
│   │   ├── modules/
│   │   │   ├── auth/
│   │   │   ├── transit/            # GTFS/CSV importer, validator, stop/route queries
│   │   │   ├── routing/            # Multimodal graph builder, time-dependent Dijkstra
│   │   │   ├── providers/          # Adapter registry & deep-link/handoff builders
│   │   │   ├── intelligence/       # 12 intelligence & ranking modules
│   │   │   ├── active_journey/     # State machine, GPS/manual step tracking, recovery
│   │   │   ├── commutes/           # Saved commutes, advice, expense/duration logs
│   │   │   ├── analytics/          # Monthly travel analytics & passenger reports
│   │   │   └── admin/              # Jinja2/HTMX admin dashboard & replay simulator
│   │   └── templates/admin/        # Server-rendered admin HTML templates
│   └── tests/
│       ├── unit/
│       └── integration/
└── web/                            # Mobile-first React + TypeScript Web App
    ├── package.json
    ├── vite.config.ts
    ├── index.html
    └── src/
        ├── main.tsx
        ├── App.tsx
        ├── core/
        │   ├── config/             # API base URL & city constants
        │   ├── theme/              # Light/dark theme tokens & context
        │   ├── api/                # Typed HTTP client & error mapper
        │   ├── storage/            # Offline cache (localStorage/IndexedDB) & auth store
        │   ├── models/             # Shared TypeScript domain enums & interfaces
        │   ├── router/             # React Router routes & bottom-nav shell
        │   └── components/         # Reusable cards, badges, icons, state views
        └── features/
            ├── onboarding/
            ├── auth/
            ├── home/
            ├── planner/            # Destination search, preferences, route comparison
            ├── explore/            # Map exploration (Leaflet), transport hub
            ├── journey/            # Journey details, active journey, transfer recovery
            ├── booking/            # Booking assistance & safe handoff
            ├── commutes/           # Saved commutes, notifications
            ├── insights/           # Monthly insights
            ├── reports/            # Passenger reporting
            └── profile/            # Profile & settings (consent, deletion, cache)
```

---

## 4. Web App Feature-First Clean Architecture

Each feature separates:
- **Presentation (`features/<name>/pages/`, `components/`):** Responsive mobile-first views, accessible controls, loading/empty/error states.
- **Domain (`core/models/`, `features/<name>/domain/`):** Pure TypeScript entities, repository contracts, and client-side state/validation helpers.
- **Data (`core/api/`, `core/storage/`, `features/<name>/data/`):** REST API repositories and offline cache persistence.

**Core Web Stack:**
- Framework & Build: React 19 + TypeScript + Vite
- Styling: Tailwind CSS v4 (mobile-first responsive frame + light/dark mode)
- Routing: `react-router-dom`
- Maps: `leaflet` (OpenStreetMap open tiles, zero paid map keys)
- Icons: `lucide-react`
- Location & Reminders: Browser Geolocation API (consent-gated) + Web Notifications / in-app reminder banner
- Testing: `vitest` + `@testing-library/react`

---

## 5. UI/UX Design System & Screen Flow

Derived from the project design references (`WhatsApp Image 2026-12-10 at 10.44.51 PM.jpeg` and `WhatsApp Image 2026-12-10 at 10.45.07 PM.jpeg`):

### Color Tokens (Light & Dark Modes)
- **Primary Blue:** `#2563EB`
- **Dark Slate (Dark Canvas / Ink):** `#0F172A`
- **Surface Light:** `#F8FAFC`
- **Slate Neutrals:** `#1E293B` (dark card), `#334155` (dark border), `#64748B` (muted text), `#E2E8F0` (light border), `#FFFFFF` (light card)
- **Semantic Status:**
  - **Success (Green):** `#10B981` (`Recommended` badge, completed leg checkmarks)
  - **Warning (Amber):** `#F59E0B` (`Fastest` / tight transfer / `Transfer at risk` alert)
  - **Error (Red):** `#EF4444` (missed connection / service disruption)

### Bottom Navigation Shell (4 Primary Tabs)
1. **Home** (`/home`) — Greeting, `"Where are you going?"` destination search trigger, featured blue `"Today's commute"` card (route, recommended departure time, arrival deadline), 2x2 quick actions (`Bus`, `Metro`, `Book ride`, `Tickets`), and active alerts.
2. **Explore** (`/explore`) — Interactive Leaflet map showing nearby stops, metro/rail corridors, and access to Transport Hub details.
3. **Commutes** (`/commutes`) — Saved recurring commutes (Home→Office, Home→College), weekday schedules, advice, and reminder controls.
4. **Insights** (`/insights`) — Monthly travel analytics (trips, spend, time saved, reliability breakdown, personal commute stats).

### Complete 18-Screen Inventory & Navigation Graph
1. **Onboarding** (`/onboarding`) → Location/notification consent intro → `/home` or `/auth`
2. **Optional Auth** (`/auth`) → Sign in / Register / Continue as Guest → `/home`
3. **Home Dashboard** (`/home`) → Search, Quick Actions, Commute card, Bell icon, Profile avatar
4. **Destination Search** (`/search`) → Origin/Destination picker + recent/offline places → `/preferences` or `/routes`
5. **Map Exploration** (`/explore`) → Nearby stops & routes → `/hub/:stopId`
6. **Journey Preferences** (`/preferences`) → Time mode (`Depart now`, `Depart later`, `Arrive by`), budget cap, priority (`Reliable`, `Fastest`, `Cheapest`, `Comfort`), accessibility → `/routes`
7. **Route Comparison** (`/routes`) → Recommended + up to 2 alternatives (`Recommended`, `Cheapest`, `Fastest`) with leg icons, duration, fare, data quality badge, recommendation reason → `/journey/:id`
8. **Journey Details** (`/journey/:id`) → Leg-by-leg breakdown, walking distances, transfer buffer, Newcomer Difficulty Index, backup plan preview, `"Start Journey"` & `"Booking Assistance"` → `/active` or `/booking`
9. **Active Journey** (`/active`) → Live state machine timeline, expected arrival, GPS/manual leg check-in, transfer risk banner → `/recovery`
10. **Transfer Recovery** (`/recovery`) → Triggered when connection is at risk/missed; compares extra fare, extra duration, new ETA; requires explicit user confirmation before switching or opening booking handoff
11. **Transport Hub** (`/hub/:stopId`) → Stop departures (PMPML/Metro/Rail), interchange walking links, accessibility & facility info
12. **Booking Assistance** (`/booking`) → Provider-aware handoff screen (official Uber deep link; safe web/app handoff + copyable pickup/drop text for PMPML, Pune Metro, IRCTC/RailOne, Ola, Rapido)
13. **Saved Commutes** (`/commutes`) → Manage recurring commutes, log actual trip duration & cost → `/commutes/new`
14. **Notifications** (`/notifications`) → Departure reminders, service disruption alerts
15. **Monthly Insights** (`/insights`) → Aggregated monthly travel metrics & commute learning summaries
16. **Passenger Reporting** (`/report`) → Submit crowding, delay, stop-issue, or fare mismatch reports
17. **Profile** (`/profile`) → Account status (Guest or Signed-in), saved preferences summary, quick links to Settings & Reports
18. **Settings** (`/settings`) → Light/Dark theme toggle, location consent toggle, offline cache status & last updated timestamp, clear commute history, delete account

---

## 6. Data Provenance, Integrity & Privacy Rules

Every schedule, fare, ETA, and disruption surfaced by the backend and displayed in the Web App MUST carry an explicit `data_quality` tag:
- `scheduled` — Verified static GTFS/CSV timetable or published fare table.
- `observed` — Recorded from genuine user logs, verified passenger reports, or authorized live feeds.
- `estimated` — Derived statistically (e.g., walking speed 4.5 km/h, timetable buffer, historical baseline).
- `simulated` — Generated exclusively by Admin replay/Monte Carlo scenarios; strictly isolated from `observed` records in storage and UI.
- `unavailable` — Live vehicle feed or external API is absent; UI explicitly shows `"Live status unavailable — using scheduled timetable"`.

**Privacy Defaults:**
- Precise GPS coordinates are used ephemerally during active journey monitoring / nearby stop lookup (with explicit user consent) and are **not** stored as a continuous location history trail by default.
- Users can delete commute logs or their entire account at any time via `DELETE /api/v1/users/me/commute-history` and `DELETE /api/v1/users/me`.
