export type DataQuality =
  | 'scheduled'
  | 'observed'
  | 'estimated'
  | 'simulated'
  | 'unavailable';

export type TransportMode =
  | 'walk'
  | 'bus'
  | 'metro'
  | 'rail'
  | 'auto'
  | 'cab'
  | 'bike_taxi';

export type PreferencePriority = 'reliable' | 'fastest' | 'cheapest' | 'comfort';

export type TimeMode = 'depart_now' | 'depart_later' | 'arrive_by';

export type JourneyState =
  | 'planned'
  | 'walking'
  | 'waiting'
  | 'onboard'
  | 'transferring'
  | 'disrupted'
  | 'replanning'
  | 'completed'
  | 'paused'
  | 'cancelled';

export interface HealthStatus {
  status: 'ok' | 'degraded';
  service: string;
  version: string;
  environment: string;
  default_city_code: string;
  database: 'connected' | 'not_configured' | 'unavailable';
}

export interface StopSummary {
  stop_id: string;
  provider_code: string;
  name: string;
  stop_type: string;
  lat: number;
  lon: number;
  distance_m?: number;
  is_accessible: boolean;
  amenities: string[];
  data_quality: DataQuality;
}

export interface StopDeparture {
  trip_id: string;
  route_id: string;
  short_name: string;
  mode: TransportMode;
  provider_code: string;
  headsign: string;
  departure_time: string;
  is_accessible: boolean;
  data_quality: DataQuality;
}

export interface HubInterchange {
  to_stop_id: string;
  to_stop_name: string;
  min_transfer_min: number;
  recommended_transfer_min: number;
  transfer_difficulty: number;
  is_covered: boolean;
  is_accessible: boolean;
  signage_notes: string;
}

export interface StopHubData {
  stop: StopSummary;
  departures: StopDeparture[];
  interchanges: HubInterchange[];
  live_feed_status: DataQuality;
  live_feed_note: string;
}

export interface DisruptionItem {
  disruption_id: string;
  provider_code: string;
  route_id: string | null;
  stop_id: string | null;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  description: string;
  data_quality: DataQuality;
  is_active: boolean;
}

export interface JourneyLeg {
  leg_index: number;
  mode: TransportMode;
  provider_code: string;
  provider_name: string;
  route_id: string | null;
  trip_id: string | null;
  from_stop_id: string | null;
  to_stop_id: string | null;
  from_name: string;
  to_name: string;
  departure_time: string;
  arrival_time: string;
  duration_min: number;
  distance_m: number;
  fare_inr: number;
  fare_is_estimated: boolean;
  data_quality: DataQuality;
  coordinates: [number, number][];
  instructions: string;
}

export interface JourneyPlan {
  journey_id: string;
  city_code: string;
  origin_label: string;
  dest_label: string;
  rank_category: 'recommended' | 'cheapest' | 'fastest' | 'backup';
  departure_time: string;
  arrival_time: string;
  total_duration_min: number;
  total_walk_m: number;
  estimated_fare_inr: number;
  fare_data_quality: DataQuality;
  savings_vs_cab_inr: number;
  monthly_savings_22_days_inr: number;
  transfer_count: number;
  newcomer_difficulty_index: number;
  difficulty_note: string;
  reliability_note: string;
  monte_carlo_on_time_pct: number | null;
  simulated_on_time_pct: number | null;
  probability_data_quality: DataQuality;
  crowding_level: string;
  recommendation_reason: string;
  data_quality: DataQuality;
  backup_journey_id: string | null;
  legs: JourneyLeg[];
}

export interface PrecomputedPlanRow {
  plan_label: string;
  title: string;
  expected_arrival: string;
  estimated_fare_inr: number;
  condition: string;
  journey_id: string | null;
  data_quality: DataQuality;
}

export interface JourneyPlanResponse {
  request_id: string;
  city_code: string;
  recommended_departure_time: string;
  journeys: JourneyPlan[];
  precomputed_plans: PrecomputedPlanRow[];
}

export interface LeaveByResponse {
  required_arrival_time: string;
  typical_journey_min: number;
  reliability_buffer_min: number;
  personal_walk_extra_min: number;
  desired_probability_pct: 80 | 90 | 95 | 99;
  achieved_probability_pct: number;
  recommended_departure_time: string;
  expected_arrival_time: string;
  trials: number;
  observed_sample_count: number;
  data_quality: DataQuality;
  note: string;
}

export interface TransferMargin {
  transfer_stop_name: string;
  interchange_arrival_time: string;
  walk_time_min: number;
  connecting_departure_time: string;
  margin_min: number;
  at_risk: boolean;
}

export interface ActiveJourneyData {
  journey_id: string;
  state: JourneyState;
  current_leg_index: number;
  simulated_delay_min: number;
  expected_arrival_time: string;
  transfer_at_risk: boolean;
  risk_reason: string;
  transfer_margin: TransferMargin | null;
  history: Array<{ from: string; to: string; timestamp: string; note: string }>;
  journey: JourneyPlan;
  ephemeral_check?: {
    distance_to_leg_end_m: number | null;
    manual_stop_confirmed: boolean;
    gps_history_stored: boolean;
  };
}

export interface RecoveryOption {
  recovery_journey_id: string;
  summary: string;
  extra_fare_inr: number;
  extra_duration_min: number;
  expected_arrival: string;
  total_fare_inr: number;
  data_quality: DataQuality;
  journey: JourneyPlan;
}

export interface RecoveryResponse {
  journey_id: string;
  current_state: JourneyState;
  transfer_at_risk: boolean;
  risk_reason: string;
  requires_user_confirmation: boolean;
  recovery_options: RecoveryOption[];
}

export interface ProviderCapabilities {
  deep_link: boolean;
  schedule_support: boolean;
  live_status: boolean;
  fare_estimate: boolean;
  direct_booking_supported: boolean;
}

export interface ProviderInfo {
  code: string;
  name: string;
  mode: string;
  is_enabled: boolean;
  capabilities: ProviderCapabilities;
}

export interface HandoffResponse {
  provider_code: string;
  provider_name: string;
  handoff_type: 'deep_link' | 'web_handoff' | 'unavailable';
  action_url: string | null;
  copyable_summary: string;
  instructions: string;
  data_quality: DataQuality;
  capabilities: ProviderCapabilities;
}

export interface SavedCommute {
  commute_id: string;
  label: string;
  origin_name: string;
  origin_lat: number;
  origin_lon: number;
  dest_name: string;
  dest_lat: number;
  dest_lon: number;
  weekdays: number[];
  arrival_deadline_hhmm: string;
  max_budget_inr: number;
  preference: PreferencePriority;
  reminder_minutes_before: number;
}

export interface PersonalWalkComparison {
  rows: Array<{
    segment: string;
    generic_min: number;
    personalized_min: number;
  }>;
  generic_total_min: number;
  personalized_total_min: number;
  delta_min?: number;
}

export interface CommuteAdvice {
  commute: SavedCommute;
  recommended_departure_time: string;
  expected_arrival_time: string;
  on_time_probability_pct: number | null;
  probability_data_quality: DataQuality;
  reliability_buffer_min: number;
  personal_learning_buffer_min: number;
  personal_walk_comparison: PersonalWalkComparison;
  alerts: Array<{
    title: string;
    description: string;
    severity: string;
    data_quality: DataQuality;
  }>;
  recommended_journey: JourneyPlan | null;
  alternatives: JourneyPlan[];
  precomputed_plans: PrecomputedPlanRow[];
}

export interface NotificationItem {
  notification_id: string;
  category: string;
  title: string;
  body: string;
  is_read: boolean;
  created_at: string;
}

export interface WeekdayAverage {
  day: string;
  avg_duration_min: number;
  trip_count: number;
}

export interface MonthlyInsights {
  month: string;
  total_journeys: number;
  total_spend_inr: number;
  total_duration_min: number;
  total_hours: number;
  avg_duration_min: number;
  on_time_rate: number | null;
  missed_connections: number;
  estimated_savings_vs_cab_inr: number;
  estimated_co2_saved_kg: number;
  mode_breakdown: Record<string, number>;
  weekday_averages: WeekdayAverage[];
  personalized_insight: string;
  personal_learning_buffer_min: number;
  personal_walk_comparison: PersonalWalkComparison;
  data_quality: DataQuality;
  note: string;
}

export interface UserProfile {
  mode: 'guest' | 'authenticated';
  user_id: string | null;
  display_name: string;
  email: string | null;
  precise_location_history_retained: boolean;
}

export interface UserPreferences {
  priority: PreferencePriority;
  max_budget_inr: number;
  max_walk_m: number;
  require_accessible: boolean;
  location_consent: boolean;
  notifications_enabled: boolean;
  personal_walk_speed_factor: number;
  personal_interchange_extra_min: number;
}

export const DATA_QUALITY_META: Record<
  DataQuality,
  { label: string; description: string }
> = {
  scheduled: {
    label: 'Scheduled',
    description: 'Published timetable or fare chart',
  },
  observed: {
    label: 'Observed',
    description: 'Verified observation or active commuter report',
  },
  estimated: {
    label: 'Estimated',
    description: 'Statistical or distance-based estimate',
  },
  simulated: {
    label: 'Simulated',
    description: '1,000-run Monte Carlo / replay simulation',
  },
  unavailable: {
    label: 'Unavailable',
    description: 'Live feed unavailable; timetable fallback',
  },
};

export const TRANSPORT_MODE_LABELS: Record<TransportMode, string> = {
  walk: 'Walk',
  bus: 'Bus',
  metro: 'Metro',
  rail: 'Rail',
  auto: 'Auto',
  cab: 'Cab',
  bike_taxi: 'Bike Taxi',
};
