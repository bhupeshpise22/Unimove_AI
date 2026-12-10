import { CheckCircle2, MinusCircle, Sparkles } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { UnimoveCard } from '../../core/components/UnimoveCard';
import { useAppState } from '../../core/state/AppStateContext';

const COMPARISON_ROWS = [
  {
    feature: 'When should I leave?',
    maps: 'Shows travel time only',
    unimove: 'Calculates exact leave-by time for your deadline',
  },
  {
    feature: 'Missed bus/metro connection',
    maps: 'Reroutes after you miss it',
    unimove: 'Warns you ahead of time with a Plan B ready',
  },
  {
    feature: 'Backup if a ride is delayed',
    maps: 'Search again manually',
    unimove: 'Precomputes Plan A, B & C before you leave',
  },
  {
    feature: 'First-time city visitors',
    maps: 'Standard map directions',
    unimove: 'Rates route ease & clear station transfer tips',
  },
  {
    feature: 'Walking speed & transfers',
    maps: 'Same generic pace for all',
    unimove: 'Adjusts to your pace (no GPS history stored)',
  },
  {
    feature: 'Monthly commute value',
    maps: 'Basic trip history',
    unimove: 'Tracks savings vs. cab & slower weekdays (e.g. Fri)',
  },
];

export function WhyUnimovePage() {
  const navigate = useNavigate();
  const { plannedJourneys } = useAppState();
  const sample = plannedJourneys[0];

  return (
    <div className="space-y-4">
      <div>
        <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#2563EB]">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          What makes UniMove different
        </span>
        <h1 className="mt-1 text-xl font-bold">
          UniMove AI vs. Standard Maps
        </h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Standard maps help you find a place. UniMove helps you reach on time
          with less stress every day.
        </p>
      </div>

      <div className="space-y-2.5">
        {COMPARISON_ROWS.map((row) => (
          <UnimoveCard key={row.feature} className="space-y-2 py-3.5">
            <p className="text-sm font-bold">{row.feature}</p>
            <div className="flex items-start gap-2 text-xs text-slate-500 dark:text-slate-400">
              <MinusCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>Standard Maps: {row.maps}</span>
            </div>
            <div className="flex items-start gap-2 text-xs font-semibold text-[#10B981]">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>UniMove AI: {row.unimove}</span>
            </div>
          </UnimoveCard>
        ))}
      </div>

      {sample && (
        <UnimoveCard variant="primary" className="space-y-1.5">
          <p className="text-xs font-semibold uppercase text-blue-100">
            Live on your current trip
          </p>
          <p className="text-sm font-bold">
            {sample.origin_label} → {sample.dest_label}
          </p>
          <p className="text-xs text-blue-100">
            Leave at {sample.departure_time} · Saves ₹
            {Math.round(sample.savings_vs_cab_inr)} vs. direct cab · Backup
            plans ready
          </p>
        </UnimoveCard>
      )}

      <button
        type="button"
        onClick={() => navigate('/preferences')}
        className="w-full rounded-xl bg-[#2563EB] py-3.5 text-sm font-bold text-white hover:bg-[#1D4ED8]"
      >
        Try Smart Leave-By Planner
      </button>
    </div>
  );
}
