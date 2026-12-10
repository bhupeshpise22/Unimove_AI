import { Lightbulb, Wallet } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getMonthlyInsights } from '../../core/api/unimoveApi';
import { LoadingStateView } from '../../core/components/StateViews';
import { UnimoveCard } from '../../core/components/UnimoveCard';
import type { MonthlyInsights } from '../../core/models/domain';
import { useAppState } from '../../core/state/AppStateContext';

export function MonthlyInsightsPage() {
  const { token } = useAppState();
  const [insights, setInsights] = useState<MonthlyInsights | null>(null);

  useEffect(() => {
    getMonthlyInsights(token)
      .then((data) => setInsights(data))
      .catch(() => {});
  }, [token]);

  if (!insights) {
    return <LoadingStateView message="Loading your monthly summary..." />;
  }

  const maxDayMin = Math.max(
    60,
    ...(insights.weekday_averages ?? []).map((w) => w.avg_duration_min),
  );
  const onTimePct =
    insights.on_time_rate != null
      ? Math.round(insights.on_time_rate * 100)
      : null;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold">Your Travel Summary</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Based on {insights.total_journeys} trips this month
        </p>
      </div>

      {/* Simple 3-Stat Summary */}
      <div className="grid grid-cols-3 gap-2.5">
        <UnimoveCard className="p-3.5 text-center">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">Spent</p>
          <p className="mt-1 text-xl font-extrabold">
            ₹{Math.round(insights.total_spend_inr)}
          </p>
        </UnimoveCard>
        <UnimoveCard className="p-3.5 text-center">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            On time
          </p>
          <p className="mt-1 text-xl font-extrabold text-[#10B981]">
            {onTimePct != null ? `${onTimePct}%` : '—'}
          </p>
        </UnimoveCard>
        <UnimoveCard className="p-3.5 text-center">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Hours
          </p>
          <p className="mt-1 text-xl font-extrabold">
            {insights.total_hours}h
          </p>
        </UnimoveCard>
      </div>

      {/* Savings vs Direct Cab */}
      <UnimoveCard className="flex items-center justify-between border-emerald-500/30 bg-emerald-500/10">
        <div className="flex items-center gap-2.5">
          <Wallet className="h-5 w-5 text-[#10B981]" aria-hidden="true" />
          <div>
            <p className="text-sm font-bold">Saved vs taking a cab</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Also avoided ~{insights.estimated_co2_saved_kg} kg CO₂
            </p>
          </div>
        </div>
        <span className="text-xl font-extrabold text-[#10B981]">
          ₹{Math.round(insights.estimated_savings_vs_cab_inr)}
        </span>
      </UnimoveCard>

      {/* Mon-Fri Average Morning Trip Time */}
      <UnimoveCard className="space-y-3">
        <h2 className="text-sm font-bold">Usual trip time by day</h2>
        <div className="space-y-2">
          {(insights.weekday_averages ?? []).map((w) => (
            <div key={w.day} className="flex items-center gap-3 text-xs">
              <span className="w-8 font-semibold text-slate-500 dark:text-slate-400">
                {w.day}
              </span>
              <div className="h-3 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  className={`h-full rounded-full ${
                    w.avg_duration_min >= 58 ? 'bg-[#F59E0B]' : 'bg-[#2563EB]'
                  }`}
                  style={{
                    width: `${Math.min(100, (w.avg_duration_min / maxDayMin) * 100)}%`,
                  }}
                />
              </div>
              <span className="w-12 text-right font-bold">
                {w.avg_duration_min > 0 ? `${Math.round(w.avg_duration_min)}m` : '—'}
              </span>
            </div>
          ))}
        </div>
      </UnimoveCard>

      {/* Helpful Tip */}
      <UnimoveCard className="space-y-1.5 border-[#2563EB]/30 bg-blue-500/5">
        <div className="flex items-center gap-1.5 text-xs font-bold text-[#2563EB]">
          <Lightbulb className="h-4 w-4" aria-hidden="true" />
          Helpful tip
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-300">
          {insights.personalized_insight}
        </p>
      </UnimoveCard>
    </div>
  );
}
