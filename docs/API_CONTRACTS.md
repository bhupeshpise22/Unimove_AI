# UniMove AI — API Contracts (`/api/v1`)

All endpoints are served under `/api/v1` (with server-rendered admin tools under `/admin`).
Every transport/routing payload explicitly carries a `data_quality` enum:
`"scheduled" | "observed" | "estimated" | "simulated" | "unavailable"`.

---

## 1. Standard Error Envelope

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Arrival deadline must be in the future for arrive_by mode.",
    "details": {}
  }
}
```

---

## 2. Core Endpoint Catalogue

| Group | Method & Path | Auth | Purpose |
|---|---|---|---|
| **System** | `GET /api/v1/health` | Public | Liveness & DB/PostGIS connectivity check |
| **Cities** | `GET /api/v1/cities` | Public | List active cities (Pune pilot initially) |
| **Transit** | `GET /api/v1/stops/nearby?city_id=&lat=&lon=&radius_m=` | Public | PostGIS nearest stops & modes |
| **Transit** | `GET /api/v1/stops/{stop_id}/hub` | Public | Hub departures, interchange links, accessibility |
| **Transit** | `GET /api/v1/routes?city_id=&mode=` | Public | List city routes with fare metadata |
| **Transit** | `GET /api/v1/disruptions?city_id=` | Public | Active service alerts & disruptions |
| **Planning** | `POST /api/v1/journeys/plan` | Public / Optional JWT | Multimodal journey optimization (recommended + up to 2 alternatives) |
| **Planning** | `GET /api/v1/journeys/{journey_id}` | Public / Optional JWT | Full journey details, legs & backup plan |
| **Active** | `POST /api/v1/active-journeys` | Public / Optional JWT | Start tracking a planned journey (`planned` -> `walking`/`waiting`) |
| **Active** | `POST /api/v1/active-journeys/{journey_id}/transition` | Public / Optional JWT | Manual/state transition (`walking`, `waiting`, `onboard`, `transferring`, `paused`, `completed`, `cancelled`) |
| **Active** | `POST /api/v1/active-journeys/{journey_id}/telemetry` | Public / Optional JWT | Ephemeral GPS check (not stored as history) + transfer feasibility check |
| **Active** | `GET /api/v1/active-journeys/{journey_id}/recovery-options` | Public / Optional JWT | Compute Plan B alternatives with extra fare, extra time, new ETA |
| **Active** | `POST /api/v1/active-journeys/{journey_id}/switch` | Public / Optional JWT | User-confirmed switch to selected recovery journey |
| **Providers** | `GET /api/v1/providers?city_id=` | Public | Adapter capabilities (`deep_link`, `schedule_support`, `live_status`) |
| **Providers** | `POST /api/v1/providers/{provider_code}/handoff` | Public | Build official Uber deep link or safe web/app handoff + copyable text |
| **Auth** | `POST /api/v1/auth/register` | Public | Optional account creation |
| **Auth** | `POST /api/v1/auth/login` | Public | JWT access + refresh token issuance |
| **Auth** | `POST /api/v1/auth/refresh` | Public | Refresh access token |
| **Privacy** | `GET /api/v1/users/me` | JWT | Profile & consent flags |
| **Privacy** | `DELETE /api/v1/users/me/commute-history` | JWT | Delete commute logs, journeys & monthly analytics |
| **Privacy** | `DELETE /api/v1/users/me` | JWT | Full account & personal data deletion |
| **Commutes** | `GET/POST /api/v1/commutes` | JWT | List / create recurring commutes |
| **Commutes** | `PATCH/DELETE /api/v1/commutes/{id}` | JWT | Update or remove saved commute |
| **Commutes** | `GET /api/v1/commutes/{id}/advice` | JWT | Deadline-aware departure time + active alerts + Plan B |
| **Commutes** | `POST /api/v1/commutes/{id}/logs` | JWT | Log actual journey duration & fare expense |
| **Preferences** | `GET/PUT /api/v1/preferences` | JWT | Get / update user travel preferences & consents |
| **Notifications** | `GET /api/v1/notifications` | JWT | List departure & disruption notifications |
| **Reports** | `POST /api/v1/reports` | Public / Optional JWT | Submit passenger disruption/crowding/fare report |
| **Insights** | `GET /api/v1/insights/monthly?month=YYYY-MM` | JWT | Monthly travel analytics & commute learning summary |
| **Admin** | `GET /admin` | Admin Key | Server-rendered Admin Web UI |
| **Admin** | `POST /api/v1/admin/datasets/import` | Admin Key | Import GTFS/CSV dataset into PostgreSQL/PostGIS |
| **Admin** | `GET /api/v1/admin/datasets/quality` | Admin Key | Data quality & coverage diagnostics |
| **Admin** | `POST /api/v1/admin/replay/simulate` | Admin Key | Run replay scenario (`source_type='simulated'`) |

---

## 3. Key Contract Schemas

### 3.1 `POST /api/v1/journeys/plan`

**Request:**
```json
{
  "city_code": "pune",
  "origin": { "label": "Kothrud Depot", "lat": 18.5074, "lon": 73.8077 },
  "destination": { "label": "COEP Technological University", "lat": 18.5293, "lon": 73.8565 },
  "time_mode": "arrive_by",
  "target_time": "2026-12-11T09:30:00+05:30",
  "budget_inr": 100.0,
  "preference": "reliable",
  "accessible_only": false,
  "max_walk_m": 1200
}
```

**Response (`200 OK`):**
```json
{
  "request_id": "9f1a...",
  "city_code": "pune",
  "recommended_departure_time": "2026-12-11T08:12:00+05:30",
  "journeys": [
    {
      "journey_id": "a1b2...",
      "rank_category": "recommended",
      "total_duration_min": 48,
      "total_walk_m": 620,
      "estimated_fare_inr": 85.0,
      "fare_data_quality": "estimated",
      "transfer_count": 1,
      "newcomer_difficulty_index": 2.4,
      "reliability_note": "Timetable buffer of 8 min included (insufficient live observations for ML prediction).",
      "recommendation_reason": "Best balance of arrival reliability before 9:30 AM and cost under ₹100.",
      "data_quality": "scheduled",
      "legs": [
        {
          "leg_index": 0,
          "mode": "auto",
          "provider_code": "uber",
          "provider_name": "Uber Auto (Handoff)",
          "from_name": "Kothrud Depot",
          "to_name": "Vanaz Metro Station",
          "planned_departure": "2026-12-11T08:12:00+05:30",
          "planned_arrival": "2026-12-11T08:22:00+05:30",
          "duration_min": 10,
          "distance_m": 2100,
          "fare_inr": 55.0,
          "fare_is_estimated": true,
          "data_quality": "estimated"
        },
        {
          "leg_index": 1,
          "mode": "metro",
          "provider_code": "pune_metro",
          "provider_name": "Pune Metro (Aqua Line)",
          "from_name": "Vanaz Metro Station",
          "to_name": "Civil Court Metro Station",
          "planned_departure": "2026-12-11T08:30:00+05:30",
          "planned_arrival": "2026-12-11T08:52:00+05:30",
          "duration_min": 22,
          "distance_m": 7800,
          "fare_inr": 30.0,
          "fare_is_estimated": false,
          "data_quality": "scheduled"
        },
        {
          "leg_index": 2,
          "mode": "walk",
          "provider_code": "walk",
          "provider_name": "Walk",
          "from_name": "Civil Court Metro Station",
          "to_name": "COEP Technological University",
          "planned_departure": "2026-12-11T08:52:00+05:30",
          "planned_arrival": "2026-12-11T09:00:00+05:30",
          "duration_min": 8,
          "distance_m": 620,
          "fare_inr": 0.0,
          "fare_is_estimated": false,
          "data_quality": "estimated"
        }
      ],
      "backup_journey_id": "b2c3..."
    }
  ]
}
```

### 3.2 `GET /api/v1/active-journeys/{journey_id}/recovery-options`

**Response (`200 OK`):**
```json
{
  "journey_id": "a1b2...",
  "current_state": "disrupted",
  "transfer_at_risk": true,
  "risk_reason": "Observed delay of 9 min reduces transfer window at Civil Court to 1 min (minimum 4 min).",
  "requires_user_confirmation": true,
  "recovery_options": [
    {
      "recovery_journey_id": "r101...",
      "summary": "Switch to PMPML Route 108 + Walk",
      "extra_fare_inr": 15.0,
      "extra_duration_min": 11,
      "expected_arrival": "2026-12-11T09:11:00+05:30",
      "data_quality": "scheduled",
      "legs": []
    },
    {
      "recovery_journey_id": "r102...",
      "summary": "Uber Auto direct from current stop",
      "extra_fare_inr": 120.0,
      "extra_duration_min": -4,
      "expected_arrival": "2026-12-11T08:56:00+05:30",
      "data_quality": "estimated",
      "legs": []
    }
  ]
}
```
