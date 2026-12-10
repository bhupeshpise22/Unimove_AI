import { apiRequest } from './apiClient';
import type {
  ActiveJourneyData,
  CommuteAdvice,
  DisruptionItem,
  HandoffResponse,
  JourneyPlan,
  JourneyPlanResponse,
  JourneyState,
  LeaveByResponse,
  MonthlyInsights,
  NotificationItem,
  PrecomputedPlanRow,
  PreferencePriority,
  ProviderInfo,
  RecoveryResponse,
  SavedCommute,
  StopHubData,
  StopSummary,
  TimeMode,
  TransportMode,
  UserPreferences,
  UserProfile,
} from '../models/domain';

function authHeaders(token: string | null): HeadersInit {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export function listStops(params?: {
  mode?: string;
  q?: string;
}): Promise<{ city_code: string; stops: StopSummary[] }> {
  const sp = new URLSearchParams({ city_code: 'pune' });
  if (params?.mode) sp.set('mode', params.mode);
  if (params?.q) sp.set('q', params.q);
  return apiRequest(`/stops?${sp.toString()}`);
}

export function getNearbyStops(
  lat: number,
  lon: number,
  radiusM = 2500,
): Promise<{ city_code: string; stops: StopSummary[] }> {
  return apiRequest(
    `/stops/nearby?city_code=pune&lat=${lat}&lon=${lon}&radius_m=${radiusM}`,
  );
}

export function getStopHub(stopId: string): Promise<StopHubData> {
  return apiRequest(`/stops/${encodeURIComponent(stopId)}/hub?city_code=pune`);
}

export function listDisruptions(): Promise<{
  city_code: string;
  disruptions: DisruptionItem[];
}> {
  return apiRequest('/disruptions?city_code=pune');
}

export function calculateLeaveBy(payload: {
  origin: { label: string; lat: number; lon: number };
  destination: { label: string; lat: number; lon: number };
  required_arrival_hhmm: string;
  desired_probability_pct: 80 | 90 | 95 | 99;
  preference: PreferencePriority;
  max_walk_m: number;
}): Promise<LeaveByResponse> {
  return apiRequest('/journeys/leave-by', {
    method: 'POST',
    body: JSON.stringify({ city_code: 'pune', ...payload }),
  });
}

export function planJourneys(payload: {
  origin: { label: string; lat: number; lon: number };
  destination: { label: string; lat: number; lon: number };
  time_mode: TimeMode;
  target_time_hhmm: string;
  budget_inr: number | null;
  preference: PreferencePriority;
  accessible_only: boolean;
  max_walk_m: number;
  avoid_modes?: TransportMode[];
}): Promise<JourneyPlanResponse> {
  return apiRequest('/journeys/plan', {
    method: 'POST',
    body: JSON.stringify({ city_code: 'pune', ...payload }),
  });
}

export function getJourneyById(journeyId: string): Promise<{
  journey: JourneyPlan;
  backup_journey: JourneyPlan | null;
  precomputed_plans: PrecomputedPlanRow[];
}> {
  return apiRequest(`/journeys/${encodeURIComponent(journeyId)}`);
}

export function startActiveJourney(
  journeyId: string,
  journeyPayload?: JourneyPlan,
): Promise<ActiveJourneyData> {
  return apiRequest('/active-journeys', {
    method: 'POST',
    body: JSON.stringify({
      journey_id: journeyId,
      journey_payload: journeyPayload ?? null,
    }),
  });
}

export function transitionActiveJourney(
  journeyId: string,
  targetState: JourneyState,
  legIndex?: number,
  note?: string,
): Promise<ActiveJourneyData> {
  return apiRequest(`/active-journeys/${encodeURIComponent(journeyId)}/transition`, {
    method: 'POST',
    body: JSON.stringify({
      target_state: targetState,
      leg_index: legIndex,
      note: note ?? '',
    }),
  });
}

export function sendActiveTelemetry(
  journeyId: string,
  payload: {
    lat?: number;
    lon?: number;
    manual_stop_confirmed?: boolean;
    observed_delay_min?: number;
  },
): Promise<ActiveJourneyData> {
  return apiRequest(`/active-journeys/${encodeURIComponent(journeyId)}/telemetry`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function getRecoveryOptions(
  journeyId: string,
): Promise<RecoveryResponse> {
  return apiRequest(
    `/active-journeys/${encodeURIComponent(journeyId)}/recovery-options`,
  );
}

export function switchActiveJourney(
  journeyId: string,
  recoveryJourneyId: string,
  confirmed: boolean,
): Promise<ActiveJourneyData> {
  return apiRequest(`/active-journeys/${encodeURIComponent(journeyId)}/switch`, {
    method: 'POST',
    body: JSON.stringify({
      recovery_journey_id: recoveryJourneyId,
      confirmed,
    }),
  });
}

export function simulateReplayDelay(
  journeyId: string,
  delayMinutes = 12,
  routeId = 'PMPML_108',
): Promise<{ status: string; data_quality: string }> {
  return apiRequest('/admin/replay/simulate', {
    method: 'POST',
    body: JSON.stringify({
      journey_id: journeyId,
      route_id: routeId,
      delay_minutes: delayMinutes,
    }),
  });
}

export function listProviders(): Promise<{ providers: ProviderInfo[] }> {
  return apiRequest('/providers');
}

export function buildProviderHandoff(
  providerCode: string,
  payload: {
    origin_label: string;
    origin_lat: number;
    origin_lon: number;
    dest_label: string;
    dest_lat: number;
    dest_lon: number;
  },
): Promise<HandoffResponse> {
  return apiRequest(`/providers/${encodeURIComponent(providerCode)}/handoff`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function registerAccount(payload: {
  email: string;
  password: string;
  display_name: string;
}): Promise<{ access_token: string; user: { user_id: string; email: string; display_name: string } }> {
  return apiRequest('/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function loginAccount(payload: {
  email: string;
  password: string;
}): Promise<{ access_token: string; user: { user_id: string; email: string; display_name: string } }> {
  return apiRequest('/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function getProfile(token: string | null): Promise<UserProfile> {
  return apiRequest('/users/me', { headers: authHeaders(token) });
}

export function deleteCommuteHistory(
  token: string | null,
): Promise<{ status: string; deleted_logs: number }> {
  return apiRequest('/users/me/commute-history', {
    method: 'DELETE',
    headers: authHeaders(token),
  });
}

export function deleteUserAccount(
  token: string,
): Promise<{ status: string }> {
  return apiRequest('/users/me', {
    method: 'DELETE',
    headers: authHeaders(token),
  });
}

export function getPreferences(
  token: string | null,
): Promise<UserPreferences> {
  return apiRequest('/preferences', { headers: authHeaders(token) });
}

export function updatePreferences(
  token: string | null,
  prefs: UserPreferences,
): Promise<UserPreferences> {
  return apiRequest('/preferences', {
    method: 'PUT',
    headers: authHeaders(token),
    body: JSON.stringify(prefs),
  });
}

export function listCommutes(
  token: string | null,
): Promise<{ commutes: SavedCommute[] }> {
  return apiRequest('/commutes', { headers: authHeaders(token) });
}

export function createCommute(
  token: string | null,
  payload: Omit<SavedCommute, 'commute_id'>,
): Promise<{ commute: SavedCommute }> {
  return apiRequest('/commutes', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
}

export function getCommuteAdvice(commuteId: string): Promise<CommuteAdvice> {
  return apiRequest(`/commutes/${encodeURIComponent(commuteId)}/advice`);
}

export function logCommuteTrip(
  token: string | null,
  commuteId: string,
  payload: {
    weekday?: string;
    actual_duration_min: number;
    actual_fare_inr: number;
    primary_mode: string;
    on_time: boolean;
    missed_connection?: boolean;
  },
): Promise<{ log_id: string; personal_extra_buffer_min: number }> {
  return apiRequest(`/commutes/${encodeURIComponent(commuteId)}/logs`, {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
}

export function listNotifications(
  token: string | null,
): Promise<{ notifications: NotificationItem[] }> {
  return apiRequest('/notifications', { headers: authHeaders(token) });
}

export function markNotificationRead(id: string): Promise<{ status: string }> {
  return apiRequest(`/notifications/${encodeURIComponent(id)}/read`, {
    method: 'POST',
  });
}

export function getMonthlyInsights(
  token: string | null,
): Promise<MonthlyInsights> {
  return apiRequest('/insights/monthly?month=2026-12', {
    headers: authHeaders(token),
  });
}

export function submitPassengerReport(payload: {
  category: 'delay' | 'crowding' | 'stop_issue' | 'fare_mismatch' | 'accessibility';
  route_id?: string | null;
  stop_id?: string | null;
  delay_minutes?: number | null;
  crowding_level?: 'Low' | 'Moderate' | 'High' | null;
  note: string;
}): Promise<{ report_id: string; status: string }> {
  return apiRequest('/reports', {
    method: 'POST',
    body: JSON.stringify({ city_code: 'pune', ...payload }),
  });
}
