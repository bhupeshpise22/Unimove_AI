import { CheckSquare } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  getRecoveryOptions,
  planJourneys,
  startActiveJourney,
  switchActiveJourney,
} from '../../core/api/unimoveApi';
import {
  EmptyStateView,
  ErrorStateView,
  LoadingStateView,
} from '../../core/components/StateViews';
import { UnimoveCard } from '../../core/components/UnimoveCard';
import type { RecoveryResponse } from '../../core/models/domain';
import { useAppState } from '../../core/state/AppStateContext';

export function TransferRecoveryPage() {
  const navigate = useNavigate();
  const { activeJourney, setActiveJourney, plannerDraft } = useAppState();
  const [recovery, setRecovery] = useState<RecoveryResponse | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!activeJourney) return;
    setLoading(true);
    getRecoveryOptions(activeJourney.journey_id)
      .then((res) => {
        setRecovery(res);
        if (res.recovery_options.length > 0) {
          setSelectedId(res.recovery_options[0].recovery_journey_id);
        }
      })
      .catch(async () => {
        try {
          const planned = await planJourneys({
            origin: {
              label: activeJourney.journey.origin_label,
              lat: plannerDraft.originLat,
              lon: plannerDraft.originLon,
            },
            destination: {
              label: activeJourney.journey.dest_label,
              lat: plannerDraft.destLat,
              lon: plannerDraft.destLon,
            },
            time_mode: 'depart_now',
            target_time_hhmm: activeJourney.journey.departure_time,
            budget_inr: null,
            preference: 'fastest',
            accessible_only: false,
            max_walk_m: 1400,
          });
          const fallbackOptions = planned.journeys.map((j) => ({
            recovery_journey_id: j.journey_id,
            summary: j.legs.map((l) => l.mode).join(' → '),
            extra_fare_inr:
              j.estimated_fare_inr - activeJourney.journey.estimated_fare_inr,
            extra_duration_min:
              j.total_duration_min - activeJourney.journey.total_duration_min,
            expected_arrival: j.arrival_time,
            total_fare_inr: j.estimated_fare_inr,
            data_quality: j.data_quality,
            journey: j,
          }));
          setRecovery({
            journey_id: activeJourney.journey_id,
            current_state: 'disrupted',
            transfer_at_risk: true,
            risk_reason: 'Alternative routes calculated from your trip.',
            requires_user_confirmation: true,
            recovery_options: fallbackOptions,
          });
          if (fallbackOptions.length > 0) {
            setSelectedId(fallbackOptions[0].recovery_journey_id);
          }
        } catch (fallbackErr) {
          setError(
            fallbackErr instanceof Error
              ? fallbackErr.message
              : 'Unable to find backup routes.',
          );
        }
      })
      .finally(() => setLoading(false));
  }, [activeJourney, plannerDraft.originLat, plannerDraft.originLon, plannerDraft.destLat, plannerDraft.destLon]);

  if (!activeJourney) {
    return (
      <EmptyStateView
        title="No active trip"
        subtitle="Backup options appear here if your current trip gets delayed."
        actionLabel="Go Home"
        onAction={() => navigate('/home')}
      />
    );
  }

  if (loading) return <LoadingStateView message="Finding backup options..." />;
  if (error || !recovery) {
    return (
      <ErrorStateView
        message={error ?? 'Backup options unavailable.'}
        onRetry={() => navigate('/active')}
      />
    );
  }

  const handleConfirmSwitch = async () => {
    if (!selectedId || !confirmed) return;
    try {
      const updated = await switchActiveJourney(
        activeJourney.journey_id,
        selectedId,
        true,
      );
      setActiveJourney(updated);
      navigate('/active');
    } catch {
      const selectedOpt = recovery.recovery_options.find(
        (o) => o.recovery_journey_id === selectedId,
      );
      const restarted = await startActiveJourney(
        selectedId,
        selectedOpt?.journey,
      );
      setActiveJourney(restarted);
      navigate('/active');
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold">Choose a Backup Route</h1>
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
          Pick another way to reach your destination on time.
        </p>
      </div>

      <div className="space-y-3">
        {recovery.recovery_options.map((opt) => {
          const isSelected = selectedId === opt.recovery_journey_id;
          return (
            <UnimoveCard
              key={opt.recovery_journey_id}
              onClick={() => setSelectedId(opt.recovery_journey_id)}
              className={`space-y-2 ${
                isSelected ? 'border-[#2563EB] ring-1 ring-[#2563EB]' : ''
              }`}
            >
              <p className="text-sm font-bold">{opt.summary}</p>
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                <span>
                  Reaches by{' '}
                  <strong className="text-[#10B981]">
                    {opt.expected_arrival}
                  </strong>
                </span>
                <span>
                  Total ₹{Math.round(opt.total_fare_inr)} (
                  {opt.extra_fare_inr >= 0
                    ? `+₹${Math.round(opt.extra_fare_inr)}`
                    : `saves ₹${Math.abs(Math.round(opt.extra_fare_inr))}`}
                  )
                </span>
              </div>
            </UnimoveCard>
          );
        })}
      </div>

      <UnimoveCard className="space-y-3">
        <label className="flex items-start gap-2.5 text-xs">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-[#2563EB]"
          />
          <span>Yes, switch my active trip to this backup route.</span>
        </label>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => navigate('/booking')}
            className="rounded-xl border border-slate-200 py-3 text-xs font-semibold dark:border-slate-700"
          >
            Book a Ride
          </button>
          <button
            type="button"
            disabled={!confirmed || !selectedId}
            onClick={handleConfirmSwitch}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-[#2563EB] py-3 text-xs font-bold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
          >
            <CheckSquare className="h-4 w-4" aria-hidden="true" />
            Switch Route
          </button>
        </div>
      </UnimoveCard>
    </div>
  );
}
