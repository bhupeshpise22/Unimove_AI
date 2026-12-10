import { ChevronDown, Play, ShieldCheck, Ticket } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { getJourneyById, startActiveJourney } from '../../core/api/unimoveApi';
import { RouteMap } from '../../core/components/RouteMap';
import { EmptyStateView } from '../../core/components/StateViews';
import { UnimoveCard } from '../../core/components/UnimoveCard';
import {
  TRANSPORT_MODE_LABELS,
  type JourneyPlan,
  type PrecomputedPlanRow,
} from '../../core/models/domain';
import { useAppState } from '../../core/state/AppStateContext';

function formatDistance(meters: number): string {
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(1)} km`;
  }
  return `${meters} m`;
}

export function JourneyDetailsPage() {
  const { journeyId } = useParams();
  const navigate = useNavigate();
  const {
    selectedJourney,
    plannedJourneys,
    precomputedPlans,
    setSelectedJourney,
    setActiveJourney,
  } = useAppState();
  const [journey, setJourney] = useState<JourneyPlan | null>(() => {
    if (selectedJourney && selectedJourney.journey_id === journeyId) {
      return selectedJourney;
    }
    return plannedJourneys.find((j) => j.journey_id === journeyId) ?? null;
  });
  const [plans, setPlans] = useState<PrecomputedPlanRow[]>(precomputedPlans);
  const [showBackups, setShowBackups] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    if (!journeyId) return;
    getJourneyById(journeyId)
      .then((res) => {
        setJourney(res.journey);
        if (res.precomputed_plans) setPlans(res.precomputed_plans);
      })
      .catch(() => {});
  }, [journeyId]);

  if (!journey) {
    return (
      <EmptyStateView
        title="Trip not found"
        subtitle="Choose where you want to go first to see step-by-step directions."
        actionLabel="Plan a Trip"
        onAction={() => navigate('/preferences')}
      />
    );
  }

  const handleStartJourney = async () => {
    setStarting(true);
    try {
      const active = await startActiveJourney(journey.journey_id, journey);
      setActiveJourney(active);
      navigate('/active');
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold">
          {journey.origin_label} → {journey.dest_label}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
          Leave at <strong>{journey.departure_time}</strong> · Reach by{' '}
          <strong>{journey.arrival_time}</strong> ·{' '}
          <strong>₹{Math.round(journey.estimated_fare_inr)}</strong>
        </p>
      </div>

      {/* Reassuring summary for newcomers & seniors */}
      <div className="flex items-center gap-2 rounded-xl bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-400">
        <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>
          {journey.newcomer_difficulty_index <= 3.0
            ? 'Easy trip for first-time visitors · Clear station signs'
            : 'Follow station signs at transfers · Backup plan ready'}
        </span>
      </div>

      {/* Simple Numbered Steps */}
      <div className="space-y-2.5">
        <h2 className="text-sm font-bold">Your Steps</h2>
        {journey.legs.map((leg, idx) => (
          <UnimoveCard key={leg.leg_index} className="space-y-1.5 py-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-wide text-[#2563EB]">
                Step {idx + 1} · {TRANSPORT_MODE_LABELS[leg.mode]}
              </span>
              <span className="text-xs font-bold">
                {leg.fare_inr > 0
                  ? `₹${Math.round(leg.fare_inr)}`
                  : 'Free'}
              </span>
            </div>
            <p className="text-sm font-bold">
              {leg.from_name} → {leg.to_name}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {leg.departure_time} to {leg.arrival_time} ({leg.duration_min}{' '}
              min · {formatDistance(leg.distance_m)})
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {leg.instructions}
            </p>
          </UnimoveCard>
        ))}
      </div>

      {/* Collapsible Backup Plans & Map */}
      {plans.length > 0 && (
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setShowBackups((v) => !v)}
            className="flex w-full items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-semibold dark:border-slate-800 dark:bg-[#1E293B]"
          >
            <span>If something changes (Backup Plans Ready)</span>
            <ChevronDown
              className={`h-4 w-4 transition-transform ${
                showBackups ? 'rotate-180' : ''
              }`}
            />
          </button>

          {showBackups && (
            <UnimoveCard className="divide-y divide-slate-200 text-xs dark:divide-slate-800">
              {plans.map((p) => (
                <div
                  key={p.plan_label}
                  className="flex items-center justify-between gap-2 py-2.5"
                >
                  <div>
                    <p className="font-bold">
                      {p.plan_label}: {p.title}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      For: {p.condition}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold">{p.expected_arrival}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      ₹{Math.round(p.estimated_fare_inr)}
                    </p>
                  </div>
                </div>
              ))}
            </UnimoveCard>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={() => setShowMap((v) => !v)}
        className="flex w-full items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-semibold dark:border-slate-800 dark:bg-[#1E293B]"
      >
        <span>{showMap ? 'Hide route map' : 'See route on map'}</span>
        <ChevronDown
          className={`h-4 w-4 transition-transform ${
            showMap ? 'rotate-180' : ''
          }`}
        />
      </button>

      {showMap && <RouteMap heightClass="h-44" legs={journey.legs} />}

      <div className="grid grid-cols-2 gap-2.5 pt-1">
        <button
          type="button"
          onClick={() => {
            setSelectedJourney(journey);
            navigate('/booking');
          }}
          className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 py-3.5 text-sm font-semibold dark:border-slate-700"
        >
          <Ticket className="h-4 w-4" aria-hidden="true" />
          Ride / Ticket
        </button>
        <button
          type="button"
          disabled={starting}
          onClick={handleStartJourney}
          className="flex items-center justify-center gap-1.5 rounded-xl bg-[#2563EB] py-3.5 text-sm font-bold text-white hover:bg-[#1D4ED8] disabled:opacity-60"
        >
          <Play className="h-4 w-4" aria-hidden="true" />
          {starting ? 'Starting...' : 'Start Trip'}
        </button>
      </div>
    </div>
  );
}
