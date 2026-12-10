import { ChevronDown, Clock, MapPin, Navigation } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { calculateLeaveBy, planJourneys } from '../../core/api/unimoveApi';
import { RouteMap } from '../../core/components/RouteMap';
import { UnimoveCard } from '../../core/components/UnimoveCard';
import type {
  LeaveByResponse,
  PreferencePriority,
} from '../../core/models/domain';
import { useAppState } from '../../core/state/AppStateContext';

const IMPORTANCE_CHOICES: Array<{
  pct: 80 | 90 | 95 | 99;
  title: string;
  hint: string;
}> = [
  { pct: 80, title: 'Relaxed', hint: 'Casual outing' },
  { pct: 90, title: 'Normal', hint: 'Daily trip' },
  { pct: 99, title: 'Must be on time', hint: 'Exam / meeting' },
];

const PRIORITIES: { id: PreferencePriority; label: string }[] = [
  { id: 'reliable', label: 'Most Reliable' },
  { id: 'cheapest', label: 'Lowest Cost' },
  { id: 'fastest', label: 'Quickest' },
  { id: 'comfort', label: 'Easy Walk' },
];

export function JourneyPreferencesPage() {
  const navigate = useNavigate();
  const {
    plannerDraft,
    setPlannerDraft,
    setPlannedJourneys,
    setSelectedJourney,
  } = useAppState();
  const [leaveBy, setLeaveBy] = useState<LeaveByResponse | null>(null);
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    calculateLeaveBy({
      origin: {
        label: plannerDraft.originLabel,
        lat: plannerDraft.originLat,
        lon: plannerDraft.originLon,
      },
      destination: {
        label: plannerDraft.destLabel,
        lat: plannerDraft.destLat,
        lon: plannerDraft.destLon,
      },
      required_arrival_hhmm: plannerDraft.targetTimeHhmm,
      desired_probability_pct: plannerDraft.desiredProbabilityPct,
      preference: plannerDraft.preference,
      max_walk_m: plannerDraft.maxWalkM,
    })
      .then((res) => {
        if (active) setLeaveBy(res);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [
    plannerDraft.originLabel,
    plannerDraft.originLat,
    plannerDraft.originLon,
    plannerDraft.destLabel,
    plannerDraft.destLat,
    plannerDraft.destLon,
    plannerDraft.targetTimeHhmm,
    plannerDraft.desiredProbabilityPct,
    plannerDraft.preference,
    plannerDraft.maxWalkM,
  ]);

  const handleFindJourneys = async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await planJourneys({
        origin: {
          label: plannerDraft.originLabel,
          lat: plannerDraft.originLat,
          lon: plannerDraft.originLon,
        },
        destination: {
          label: plannerDraft.destLabel,
          lat: plannerDraft.destLat,
          lon: plannerDraft.destLon,
        },
        time_mode: plannerDraft.timeMode,
        target_time_hhmm: plannerDraft.targetTimeHhmm,
        budget_inr: plannerDraft.budgetInr,
        preference: plannerDraft.preference,
        accessible_only: plannerDraft.accessibleOnly,
        max_walk_m: plannerDraft.maxWalkM,
      });
      setPlannedJourneys(res.journeys, res.precomputed_plans ?? []);
      if (res.journeys.length > 0) {
        setSelectedJourney(res.journeys[0]);
      }
      navigate('/routes');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not find routes.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold">Plan Your Trip</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Simple 3-step check to know when to leave and how to go
        </p>
      </div>

      {/* Step 1: Where */}
      <UnimoveCard
        onClick={() => navigate('/search')}
        className="space-y-2.5"
      >
        <div className="flex items-center justify-between text-xs font-semibold text-[#2563EB]">
          <span>1. Where are you going?</span>
          <span>Change</span>
        </div>
        <div className="flex items-center gap-2.5 text-sm">
          <Navigation className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
          <span className="truncate font-semibold">
            {plannerDraft.originLabel}
          </span>
        </div>
        <div className="flex items-center gap-2.5 text-sm">
          <MapPin className="h-4 w-4 text-[#EF4444]" aria-hidden="true" />
          <span className="truncate font-semibold">
            {plannerDraft.destLabel}
          </span>
        </div>
      </UnimoveCard>

      {/* Step 2 & 3: When & How important is being on time */}
      <UnimoveCard className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-sm font-bold">
            <Clock className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
            2. Reach before
          </label>
          <input
            type="time"
            value={plannerDraft.targetTimeHhmm}
            onChange={(e) =>
              setPlannerDraft((p) => ({
                ...p,
                timeMode: 'arrive_by',
                targetTimeHhmm: e.target.value,
              }))
            }
            className="rounded-xl border border-slate-200 bg-transparent px-3 py-2 text-sm font-bold dark:border-slate-700"
          />
        </div>

        <div>
          <p className="mb-2 text-sm font-bold">
            3. How important is being on time?
          </p>
          <div className="grid grid-cols-3 gap-2">
            {IMPORTANCE_CHOICES.map((item) => {
              const selected =
                plannerDraft.desiredProbabilityPct === item.pct ||
                (item.pct === 90 && plannerDraft.desiredProbabilityPct === 95);
              return (
                <button
                  key={item.pct}
                  type="button"
                  onClick={() =>
                    setPlannerDraft((p) => ({
                      ...p,
                      desiredProbabilityPct: item.pct,
                    }))
                  }
                  className={`rounded-xl border px-2 py-2.5 text-center text-xs ${
                    selected
                      ? 'border-[#2563EB] bg-[#2563EB] text-white'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <p className="font-bold">{item.title}</p>
                  <p className="mt-0.5 text-[11px] opacity-85">{item.hint}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Simple Plain-English Leave-By Result */}
        {leaveBy && (
          <div className="rounded-xl bg-blue-500/10 p-3.5">
            <div className="flex items-baseline justify-between">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Suggested time to leave
              </span>
              <span className="text-2xl font-extrabold text-[#2563EB]">
                {leaveBy.recommended_departure_time}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              Takes about {leaveBy.typical_journey_min} min (plus{' '}
              {leaveBy.reliability_buffer_min} min extra safety time so you
              don&apos;t rush).
            </p>
          </div>
        )}
      </UnimoveCard>

      {/* Progressive Disclosure: Optional Preferences */}
      <button
        type="button"
        onClick={() => setShowMoreOptions((v) => !v)}
        className="flex w-full items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-semibold dark:border-slate-800 dark:bg-[#1E293B]"
      >
        <span>More options (budget, step-free access, map)</span>
        <ChevronDown
          className={`h-4 w-4 transition-transform ${
            showMoreOptions ? 'rotate-180' : ''
          }`}
        />
      </button>

      {showMoreOptions && (
        <UnimoveCard className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <label className="text-xs font-semibold">Max budget (₹)</label>
            <input
              type="number"
              min={10}
              max={1000}
              value={plannerDraft.budgetInr ?? ''}
              onChange={(e) =>
                setPlannerDraft((p) => ({
                  ...p,
                  budgetInr: e.target.value ? Number(e.target.value) : null,
                }))
              }
              className="w-24 rounded-xl border border-slate-200 bg-transparent px-3 py-1.5 text-right text-sm dark:border-slate-700"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            {PRIORITIES.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                onClick={() =>
                  setPlannerDraft((p) => ({ ...p, preference: id }))
                }
                className={`rounded-xl py-2 text-xs font-semibold ${
                  plannerDraft.preference === id
                    ? 'bg-[#2563EB] text-white'
                    : 'border border-slate-200 dark:border-slate-700'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <label className="flex items-center justify-between text-xs">
            <span>Step-free / Accessible stations only</span>
            <input
              type="checkbox"
              checked={plannerDraft.accessibleOnly}
              onChange={(e) =>
                setPlannerDraft((p) => ({
                  ...p,
                  accessibleOnly: e.target.checked,
                }))
              }
              className="h-4 w-4 accent-[#2563EB]"
            />
          </label>

          <RouteMap
            heightClass="h-40"
            originPoint={{
              label: plannerDraft.originLabel,
              lat: plannerDraft.originLat,
              lon: plannerDraft.originLon,
            }}
            destPoint={{
              label: plannerDraft.destLabel,
              lat: plannerDraft.destLat,
              lon: plannerDraft.destLon,
            }}
          />
        </UnimoveCard>
      )}

      {error && (
        <p className="rounded-xl bg-red-500/10 px-3 py-2 text-xs font-medium text-[#EF4444]">
          {error}
        </p>
      )}

      <button
        type="button"
        disabled={loading}
        onClick={handleFindJourneys}
        className="w-full rounded-xl bg-[#2563EB] py-4 text-base font-bold text-white hover:bg-[#1D4ED8] disabled:opacity-60"
      >
        {loading ? 'Finding best routes...' : 'Show Best Routes'}
      </button>
    </div>
  );
}
