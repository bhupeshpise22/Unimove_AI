import { ChevronRight, Wallet } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { EmptyStateView } from '../../core/components/StateViews';
import { UnimoveCard } from '../../core/components/UnimoveCard';
import { TRANSPORT_MODE_LABELS } from '../../core/models/domain';
import { useAppState } from '../../core/state/AppStateContext';

const FRIENDLY_CATEGORY: Record<string, { label: string; color: string }> = {
  recommended: { label: 'Best Choice', color: 'text-[#10B981]' },
  cheapest: { label: 'Lowest Cost', color: 'text-[#2563EB]' },
  fastest: { label: 'Fastest', color: 'text-[#F59E0B]' },
  backup: { label: 'Backup', color: 'text-slate-400' },
};

export function RouteComparisonPage() {
  const navigate = useNavigate();
  const { plannedJourneys, plannerDraft, setSelectedJourney } = useAppState();

  if (plannedJourneys.length === 0) {
    return (
      <EmptyStateView
        title="No routes ready yet"
        subtitle="Pick where you're going and when to reach to see the easiest options."
        actionLabel="Plan a Trip"
        onAction={() => navigate('/preferences')}
      />
    );
  }

  const topSavings = plannedJourneys[0]?.savings_vs_cab_inr ?? 0;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold">Choose How to Travel</h1>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          {plannerDraft.originLabel} → {plannerDraft.destLabel} (by{' '}
          {plannerDraft.targetTimeHhmm})
        </p>
      </div>

      {topSavings > 0 && (
        <div className="flex items-center gap-2 rounded-xl bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-400">
          <Wallet className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Our Best Choice saves about{' '}
            <strong>₹{Math.round(topSavings)}</strong> compared to a direct cab.
          </span>
        </div>
      )}

      <div className="space-y-3">
        {plannedJourneys.map((journey) => {
          const cat =
            FRIENDLY_CATEGORY[journey.rank_category] ??
            FRIENDLY_CATEGORY.recommended;
          return (
            <UnimoveCard
              key={journey.journey_id}
              onClick={() => {
                setSelectedJourney(journey);
                navigate(`/journey/${journey.journey_id}`);
              }}
              className="space-y-3 p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`text-xs font-extrabold uppercase ${cat.color}`}>
                  {cat.label}
                </span>
                {journey.simulated_on_time_pct != null && (
                  <span className="text-xs font-semibold text-[#10B981]">
                    {Math.round(journey.simulated_on_time_pct)}% chance on time
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
                {journey.legs.map((leg, idx) => (
                  <span
                    key={leg.leg_index}
                    className="inline-flex items-center gap-1"
                  >
                    <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs dark:bg-slate-800">
                      {TRANSPORT_MODE_LABELS[leg.mode]}
                    </span>
                    {idx < journey.legs.length - 1 && (
                      <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                    )}
                  </span>
                ))}
              </div>

              <div className="flex items-baseline justify-between">
                <div>
                  <span className="text-2xl font-extrabold">
                    {journey.total_duration_min} min
                  </span>
                  <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">
                    Leave {journey.departure_time} · Reach {journey.arrival_time}
                  </span>
                </div>
                <span className="text-2xl font-extrabold">
                  ₹{Math.round(journey.estimated_fare_inr)}
                </span>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-300">
                {journey.rank_category === 'recommended'
                  ? 'Safer for your deadline than faster risky connections · '
                  : ''}
                {journey.transfer_count === 0
                  ? 'Direct trip · No changes'
                  : `${journey.transfer_count} change(s)`}{' '}
                ·{' '}
                {journey.newcomer_difficulty_index <= 3.0
                  ? 'Very easy for first-time visitors'
                  : 'Clear signs at stations'}
              </p>
            </UnimoveCard>
          );
        })}
      </div>
    </div>
  );
}
