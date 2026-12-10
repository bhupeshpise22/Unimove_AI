# UniMove AI — Database Design (PostgreSQL + PostGIS)

All geographic data uses **PostGIS** (`GEOGRAPHY(POINT, 4326)` / `GEOMETRY(LINESTRING, 4326)`) with GIST spatial indexes. Every transit and planning entity is scoped by `city_id` to support multi-city expansion.

---

## 1. Entity Relationship Diagram

```mermaid
erDiagram
    cities ||--o{ providers : operates_in
    cities ||--o{ stops : contains
    cities ||--o{ routes : contains
    cities ||--o{ disruptions : affects
    providers ||--o{ routes : operates
    routes ||--o{ trips : has
    service_calendars ||--o{ trips : schedules
    trips ||--o{ stop_times : sequences
    stops ||--o{ stop_times : visited_by
    stops ||--o{ walking_links : connects_from
    stops ||--o{ interchanges : hub_from
    users ||--o| preferences : has
    users ||--o{ saved_commutes : saves
    users ||--o{ journeys : plans
    journeys ||--o{ journey_legs : comprises
    stops ||--o{ observations : recorded_at
    routes ||--o{ observations : observed_on
    users ||--o{ notifications : receives
    users ||--o{ reports : submits
    users ||--o{ analytics : summarizes
```

---

## 2. Core Schema Definitions

### 2.1 Multi-City & Provider Metadata
- **`cities`**
  - `id` (UUID, PK), `code` (VARCHAR(32), UNIQUE — e.g. `'pune'`), `name` (VARCHAR(100)), `country_code` (CHAR(2)), `timezone` (VARCHAR(64) — `'Asia/Kolkata'`), `center_lat` (DOUBLE PRECISION), `center_lon` (DOUBLE PRECISION), `bbox_geojson` (JSONB), `is_active` (BOOLEAN), `created_at` (TIMESTAMPTZ)
- **`providers`**
  - `id` (UUID, PK), `city_id` (UUID, FK -> `cities.id`, NULLABLE for national/Pan-India adapters like IRCTC/Uber), `code` (VARCHAR(40), UNIQUE — `'pmpml'`, `'pune_metro'`, `'indian_railways'`, `'irctc_railone'`, `'uber'`, `'ola'`, `'rapido'`, `'ondc_future'`), `name` (VARCHAR(120)), `mode` (VARCHAR(32) — `'bus' | 'metro' | 'rail' | 'cab' | 'auto' | 'bike_taxi' | 'multimodal'`), `capabilities` (JSONB — `{deep_link, schedule_support, live_status, fare_estimate}`), `handoff_url_template` (TEXT), `is_enabled` (BOOLEAN), `created_at` (TIMESTAMPTZ)

### 2.2 Public Transit Network (GTFS/CSV-Aligned)
- **`stops`**
  - `id` (UUID, PK), `city_id` (UUID, FK -> `cities.id`), `provider_id` (UUID, FK -> `providers.id`), `external_stop_code` (VARCHAR(64)), `name` (VARCHAR(200)), `stop_type` (VARCHAR(32) — `'bus_stop' | 'metro_station' | 'rail_station' | 'hub'`), `location` (`GEOGRAPHY(POINT, 4326)`), `is_accessible` (BOOLEAN DEFAULT FALSE), `amenities` (JSONB), `data_quality` (VARCHAR(20) DEFAULT `'scheduled'`), `updated_at` (TIMESTAMPTZ)
  - Indexes: `GIST(location)`, `INDEX(city_id, name)`, `UNIQUE(city_id, provider_id, external_stop_code)`
- **`routes`**
  - `id` (UUID, PK), `city_id` (UUID, FK -> `cities.id`), `provider_id` (UUID, FK -> `providers.id`), `external_route_code` (VARCHAR(64)), `short_name` (VARCHAR(64)), `long_name` (VARCHAR(255)), `mode` (VARCHAR(32) — `'bus' | 'metro' | 'rail'`), `base_fare_inr` (NUMERIC(8,2)), `fare_per_km_inr` (NUMERIC(8,2)), `fare_rules` (JSONB), `is_active` (BOOLEAN DEFAULT TRUE), `data_quality` (VARCHAR(20) DEFAULT `'scheduled'`)
- **`service_calendars`**
  - `id` (UUID, PK), `city_id` (UUID, FK -> `cities.id`), `service_code` (VARCHAR(64)), `mon`..`sun` (BOOLEAN), `start_date` (DATE), `end_date` (DATE), `exceptions` (JSONB — added/removed dates)
- **`trips`**
  - `id` (UUID, PK), `city_id` (UUID, FK -> `cities.id`), `route_id` (UUID, FK -> `routes.id`), `calendar_id` (UUID, FK -> `service_calendars.id`), `external_trip_code` (VARCHAR(64)), `direction_id` (SMALLINT), `headsign` (VARCHAR(200)), `is_accessible` (BOOLEAN DEFAULT FALSE)
- **`stop_times`**
  - `id` (BIGINT, PK IDENTITY), `trip_id` (UUID, FK -> `trips.id` ON DELETE CASCADE), `stop_id` (UUID, FK -> `stops.id`), `stop_sequence` (INTEGER), `arrival_sec` (INTEGER — seconds since service midnight), `departure_sec` (INTEGER), `cumulative_dist_m` (INTEGER)
  - Indexes: `INDEX(trip_id, stop_sequence)`, `INDEX(stop_id, departure_sec)` (critical for time-dependent Dijkstra)
- **`walking_links`**
  - `id` (UUID, PK), `city_id` (UUID, FK -> `cities.id`), `from_stop_id` (UUID, FK -> `stops.id`), `to_stop_id` (UUID, FK -> `stops.id`), `distance_m` (INTEGER), `duration_sec` (INTEGER), `is_accessible` (BOOLEAN DEFAULT TRUE), `source` (VARCHAR(32) — `'postgis_computed' | 'curated'`)
  - Indexes: `INDEX(from_stop_id)`, `UNIQUE(from_stop_id, to_stop_id)`
- **`interchanges`**
  - `id` (UUID, PK), `city_id` (UUID, FK -> `cities.id`), `from_stop_id` (UUID, FK -> `stops.id`), `to_stop_id` (UUID, FK -> `stops.id`), `min_transfer_sec` (INTEGER — minimum buffer), `recommended_transfer_sec` (INTEGER), `transfer_difficulty` (SMALLINT — 1 to 5), `signage_notes` (TEXT), `is_covered` (BOOLEAN DEFAULT FALSE), `is_accessible` (BOOLEAN DEFAULT FALSE)

### 2.3 Users, Preferences & Saved Commutes
- **`users`** *(optional — guest planning does not create a row unless user registers)*
  - `id` (UUID, PK), `email` (VARCHAR(255), UNIQUE), `password_hash` (TEXT), `display_name` (VARCHAR(100)), `home_city_id` (UUID, FK -> `cities.id`), `is_active` (BOOLEAN DEFAULT TRUE), `created_at` (TIMESTAMPTZ)
- **`preferences`**
  - `id` (UUID, PK), `user_id` (UUID, FK -> `users.id` ON DELETE CASCADE, UNIQUE), `device_token_hash` (VARCHAR(128), NULLABLE — for anonymous preference persistence if opted in), `priority` (VARCHAR(24) — `'reliable' | 'fastest' | 'cheapest' | 'comfort'`), `max_budget_inr` (NUMERIC(8,2)), `max_walk_m` (INTEGER DEFAULT 1200), `require_accessible` (BOOLEAN DEFAULT FALSE), `avoid_modes` (JSONB DEFAULT `'[]'`), `location_consent` (BOOLEAN DEFAULT FALSE), `notifications_enabled` (BOOLEAN DEFAULT TRUE), `updated_at` (TIMESTAMPTZ)
- **`saved_commutes`**
  - `id` (UUID, PK), `user_id` (UUID, FK -> `users.id` ON DELETE CASCADE), `city_id` (UUID, FK -> `cities.id`), `label` (VARCHAR(80) — e.g., `'Home -> College'`), `origin_name` (VARCHAR(200)), `origin_lat` (DOUBLE PRECISION), `origin_lon` (DOUBLE PRECISION), `dest_name` (VARCHAR(200)), `dest_lat` (DOUBLE PRECISION), `dest_lon` (DOUBLE PRECISION), `weekdays` (SMALLINT[] — `[1,2,3,4,5]`), `arrival_deadline_time` (TIME), `max_budget_inr` (NUMERIC(8,2)), `preference_mode` (VARCHAR(24)), `reminder_minutes_before` (INTEGER DEFAULT 15), `is_active` (BOOLEAN DEFAULT TRUE), `created_at` (TIMESTAMPTZ)

### 2.4 Journeys, Legs & Active Journey Tracking
- **`journeys`**
  - `id` (UUID, PK), `city_id` (UUID, FK -> `cities.id`), `user_id` (UUID, FK -> `users.id` ON DELETE SET NULL), `commute_id` (UUID, FK -> `saved_commutes.id` ON DELETE SET NULL), `parent_journey_id` (UUID, FK -> `journeys.id` NULLABLE — links recovery Plan B to original journey), `origin_label` (VARCHAR(200)), `dest_label` (VARCHAR(200)), `origin_point` (`GEOGRAPHY(POINT, 4326)`), `dest_point` (`GEOGRAPHY(POINT, 4326)`), `time_mode` (VARCHAR(20) — `'depart_now' | 'depart_later' | 'arrive_by'`), `target_time` (TIMESTAMPTZ), `rank_category` (VARCHAR(24) — `'recommended' | 'cheapest' | 'fastest' | 'backup'`), `total_duration_sec` (INTEGER), `total_walk_m` (INTEGER), `estimated_fare_inr` (NUMERIC(8,2)), `transfer_count` (SMALLINT), `reliability_score` (NUMERIC(5,4) NULLABLE), `newcomer_difficulty` (NUMERIC(4,2)), `recommendation_reason` (TEXT), `data_quality` (VARCHAR(20)), `state` (VARCHAR(24) — `'planned' | 'walking' | 'waiting' | 'onboard' | 'transferring' | 'disrupted' | 'replanning' | 'completed' | 'paused' | 'cancelled'`), `current_leg_index` (SMALLINT DEFAULT 0), `actual_duration_sec` (INTEGER NULLABLE), `actual_fare_inr` (NUMERIC(8,2) NULLABLE), `created_at` (TIMESTAMPTZ), `updated_at` (TIMESTAMPTZ)
- **`journey_legs`**
  - `id` (UUID, PK), `journey_id` (UUID, FK -> `journeys.id` ON DELETE CASCADE), `leg_index` (SMALLINT), `mode` (VARCHAR(24) — `'walk' | 'bus' | 'metro' | 'rail' | 'auto' | 'cab' | 'bike_taxi'`), `provider_code` (VARCHAR(40)), `route_id` (UUID, FK -> `routes.id` NULLABLE), `trip_id` (UUID, FK -> `trips.id` NULLABLE), `from_stop_id` (UUID, FK -> `stops.id` NULLABLE), `to_stop_id` (UUID, FK -> `stops.id` NULLABLE), `from_name` (VARCHAR(200)), `to_name` (VARCHAR(200)), `planned_departure` (TIMESTAMPTZ), `planned_arrival` (TIMESTAMPTZ), `distance_m` (INTEGER), `duration_sec` (INTEGER), `fare_inr` (NUMERIC(8,2)), `fare_is_estimated` (BOOLEAN), `data_quality` (VARCHAR(20)), `geometry_geojson` (JSONB), `instructions` (TEXT), `status` (VARCHAR(24) DEFAULT `'pending'`)

### 2.5 Observations, Disruptions, Reports, Notifications & Analytics
- **`observations`** *(Strictly separates real observations from replay/Monte Carlo simulations)*
  - `id` (BIGINT, PK IDENTITY), `city_id` (UUID, FK -> `cities.id`), `route_id` (UUID, FK -> `routes.id` NULLABLE), `stop_id` (UUID, FK -> `stops.id` NULLABLE), `trip_id` (UUID, FK -> `trips.id` NULLABLE), `observed_at` (TIMESTAMPTZ), `delay_sec` (INTEGER), `source_type` (VARCHAR(20) — `'observed' | 'simulated'`), `source_detail` (VARCHAR(64) — `'commuter_log' | 'operator_feed' | 'replay_scenario'`), `weather_tag` (VARCHAR(24) NULLABLE), `created_at` (TIMESTAMPTZ)
  - Indexes: `INDEX(city_id, source_type, route_id, observed_at)`
- **`disruptions`**
  - `id` (UUID, PK), `city_id` (UUID, FK -> `cities.id`), `provider_code` (VARCHAR(40)), `route_id` (UUID, FK -> `routes.id` NULLABLE), `stop_id` (UUID, FK -> `stops.id` NULLABLE), `severity` (VARCHAR(20) — `'info' | 'warning' | 'critical'`), `title` (VARCHAR(200)), `description` (TEXT), `data_quality` (VARCHAR(20)), `starts_at` (TIMESTAMPTZ), `ends_at` (TIMESTAMPTZ NULLABLE), `is_active` (BOOLEAN DEFAULT TRUE)
- **`reports`**
  - `id` (UUID, PK), `city_id` (UUID, FK -> `cities.id`), `user_id` (UUID, FK -> `users.id` ON DELETE SET NULL), `route_id` (UUID, FK -> `routes.id` NULLABLE), `stop_id` (UUID, FK -> `stops.id` NULLABLE), `category` (VARCHAR(32) — `'delay' | 'crowding' | 'stop_issue' | 'fare_mismatch' | 'accessibility'`), `delay_minutes` (INTEGER NULLABLE), `note` (TEXT), `is_verified` (BOOLEAN DEFAULT FALSE), `created_at` (TIMESTAMPTZ)
- **`notifications`**
  - `id` (UUID, PK), `user_id` (UUID, FK -> `users.id` ON DELETE CASCADE), `commute_id` (UUID, FK -> `saved_commutes.id` ON DELETE SET NULL), `category` (VARCHAR(32) — `'departure_reminder' | 'disruption_alert' | 'recovery_alert'`), `title` (VARCHAR(200)), `body` (TEXT), `is_read` (BOOLEAN DEFAULT FALSE), `scheduled_for` (TIMESTAMPTZ NULLABLE), `created_at` (TIMESTAMPTZ)
- **`analytics`** *(Monthly travel analytics — zero precise GPS coordinates stored)*
  - `id` (UUID, PK), `user_id` (UUID, FK -> `users.id` ON DELETE CASCADE), `city_id` (UUID, FK -> `cities.id`), `month` (CHAR(7) — `'YYYY-MM'`), `total_journeys` (INTEGER), `completed_journeys` (INTEGER), `total_spend_inr` (NUMERIC(10,2)), `total_duration_min` (INTEGER), `estimated_co2_saved_kg` (NUMERIC(8,2)), `mode_breakdown` (JSONB), `on_time_rate` (NUMERIC(5,4) NULLABLE), `updated_at` (TIMESTAMPTZ)
  - Indexes: `UNIQUE(user_id, city_id, month)`
- **`dataset_imports`** *(Admin audit & data-quality tracking)*
  - `id` (UUID, PK), `city_id` (UUID, FK -> `cities.id`), `provider_code` (VARCHAR(40)), `dataset_format` (VARCHAR(20) — `'gtfs' | 'csv'`), `status` (VARCHAR(20) — `'pending' | 'validated' | 'imported' | 'failed'`), `summary_stats` (JSONB), `validation_errors` (JSONB), `imported_at` (TIMESTAMPTZ)
