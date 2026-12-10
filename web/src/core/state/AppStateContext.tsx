import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import * as api from '../api/unimoveApi';
import type {
  ActiveJourneyData,
  JourneyPlan,
  PrecomputedPlanRow,
  PreferencePriority,
  TimeMode,
  UserPreferences,
  UserProfile,
} from '../models/domain';
import {
  getLastCacheTimestamp,
  readOfflineCache,
  writeOfflineCache,
} from '../storage/offlineCache';

export interface PlannerDraft {
  originLabel: string;
  originLat: number;
  originLon: number;
  destLabel: string;
  destLat: number;
  destLon: number;
  timeMode: TimeMode;
  targetTimeHhmm: string;
  desiredProbabilityPct: 80 | 90 | 95 | 99;
  budgetInr: number | null;
  preference: PreferencePriority;
  accessibleOnly: boolean;
  maxWalkM: number;
}

interface AppStateContextValue {
  token: string | null;
  profile: UserProfile;
  preferences: UserPreferences;
  onboardingDone: boolean;
  offlineMode: boolean;
  lastCacheUpdate: string | null;
  plannerDraft: PlannerDraft;
  plannedJourneys: JourneyPlan[];
  precomputedPlans: PrecomputedPlanRow[];
  selectedJourney: JourneyPlan | null;
  activeJourney: ActiveJourneyData | null;
  setToken: (token: string | null) => void;
  setOnboardingDone: (done: boolean) => void;
  setOfflineMode: (offline: boolean) => void;
  setPlannerDraft: (updater: (prev: PlannerDraft) => PlannerDraft) => void;
  setPlannedJourneys: (
    journeys: JourneyPlan[],
    plans?: PrecomputedPlanRow[],
  ) => void;
  setSelectedJourney: (journey: JourneyPlan | null) => void;
  setActiveJourney: (active: ActiveJourneyData | null) => void;
  refreshProfileAndPrefs: () => Promise<void>;
  updateUserPreferences: (prefs: UserPreferences) => Promise<void>;
  markCacheSynced: () => void;
}

const TOKEN_KEY = 'unimove_auth_token';
const ONBOARDING_KEY = 'unimove_onboarding_done';

const DEFAULT_DRAFT: PlannerDraft = {
  originLabel: 'Kothrud Depot',
  originLat: 18.5074,
  originLon: 73.8077,
  destLabel: 'COEP Technological University',
  destLat: 18.5293,
  destLon: 73.8565,
  timeMode: 'arrive_by',
  targetTimeHhmm: '09:30',
  desiredProbabilityPct: 90,
  budgetInr: 100,
  preference: 'reliable',
  accessibleOnly: false,
  maxWalkM: 1200,
};

const DEFAULT_PROFILE: UserProfile = {
  mode: 'guest',
  user_id: null,
  display_name: 'Sachin',
  email: null,
  precise_location_history_retained: false,
};

const DEFAULT_PREFS: UserPreferences = {
  priority: 'reliable',
  max_budget_inr: 120,
  max_walk_m: 1200,
  require_accessible: false,
  location_consent: false,
  notifications_enabled: true,
  personal_walk_speed_factor: 1.25,
  personal_interchange_extra_min: 2,
};

const AppStateContext = createContext<AppStateContextValue | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [token, setTokenState] = useState<string | null>(() =>
    localStorage.getItem(TOKEN_KEY),
  );
  const [onboardingDone, setOnboardingDoneState] = useState<boolean>(
    () => localStorage.getItem(ONBOARDING_KEY) === 'true',
  );
  const [offlineMode, setOfflineMode] = useState<boolean>(false);
  const [lastCacheUpdate, setLastCacheUpdate] = useState<string | null>(() =>
    getLastCacheTimestamp(),
  );
  const [profile, setProfile] = useState<UserProfile>(DEFAULT_PROFILE);
  const [preferences, setPreferences] = useState<UserPreferences>(DEFAULT_PREFS);
  const [plannerDraft, setPlannerDraftState] =
    useState<PlannerDraft>(DEFAULT_DRAFT);
  const [plannedJourneys, setPlannedJourneysState] = useState<JourneyPlan[]>(
    () => readOfflineCache<JourneyPlan[]>('recent_journeys') ?? [],
  );
  const [precomputedPlans, setPrecomputedPlans] = useState<
    PrecomputedPlanRow[]
  >(() => readOfflineCache<PrecomputedPlanRow[]>('recent_plans') ?? []);
  const [selectedJourney, setSelectedJourney] = useState<JourneyPlan | null>(
    null,
  );
  const [activeJourney, setActiveJourney] = useState<ActiveJourneyData | null>(
    null,
  );

  const setToken = useCallback((next: string | null) => {
    setTokenState(next);
    if (next) {
      localStorage.setItem(TOKEN_KEY, next);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
  }, []);

  const setOnboardingDone = useCallback((done: boolean) => {
    setOnboardingDoneState(done);
    localStorage.setItem(ONBOARDING_KEY, done ? 'true' : 'false');
  }, []);

  const setPlannerDraft = useCallback(
    (updater: (prev: PlannerDraft) => PlannerDraft) => {
      setPlannerDraftState(updater);
    },
    [],
  );

  const setPlannedJourneys = useCallback(
    (journeys: JourneyPlan[], plans: PrecomputedPlanRow[] = []) => {
      setPlannedJourneysState(journeys);
      setPrecomputedPlans(plans);
      const ts = writeOfflineCache('recent_journeys', journeys);
      writeOfflineCache('recent_plans', plans);
      setLastCacheUpdate(ts);
    },
    [],
  );

  const markCacheSynced = useCallback(() => {
    setLastCacheUpdate(getLastCacheTimestamp());
  }, []);

  const refreshProfileAndPrefs = useCallback(async () => {
    try {
      const [me, prefs] = await Promise.all([
        api.getProfile(token),
        api.getPreferences(token),
      ]);
      setProfile({
        ...me,
        display_name:
          me.mode === 'guest' ? 'Sachin (Guest)' : me.display_name,
      });
      setPreferences(prefs);
    } catch {
      // Keep safe defaults when offline
    }
  }, [token]);

  const updateUserPreferences = useCallback(
    async (prefs: UserPreferences) => {
      setPreferences(prefs);
      try {
        const saved = await api.updatePreferences(token, prefs);
        setPreferences(saved);
      } catch {
        // Persist locally even if offline
      }
    },
    [token],
  );

  useEffect(() => {
    refreshProfileAndPrefs();
  }, [refreshProfileAndPrefs]);

  const value = useMemo<AppStateContextValue>(
    () => ({
      token,
      profile,
      preferences,
      onboardingDone,
      offlineMode,
      lastCacheUpdate,
      plannerDraft,
      plannedJourneys,
      precomputedPlans,
      selectedJourney,
      activeJourney,
      setToken,
      setOnboardingDone,
      setOfflineMode,
      setPlannerDraft,
      setPlannedJourneys,
      setSelectedJourney,
      setActiveJourney,
      refreshProfileAndPrefs,
      updateUserPreferences,
      markCacheSynced,
    }),
    [
      token,
      profile,
      preferences,
      onboardingDone,
      offlineMode,
      lastCacheUpdate,
      plannerDraft,
      plannedJourneys,
      precomputedPlans,
      selectedJourney,
      activeJourney,
      setToken,
      setOnboardingDone,
      setPlannerDraft,
      setPlannedJourneys,
      refreshProfileAndPrefs,
      updateUserPreferences,
      markCacheSynced,
    ],
  );

  return (
    <AppStateContext.Provider value={value}>
      {children}
    </AppStateContext.Provider>
  );
}

export function useAppState(): AppStateContextValue {
  const ctx = useContext(AppStateContext);
  if (!ctx) {
    throw new Error('useAppState must be used inside AppStateProvider');
  }
  return ctx;
}
