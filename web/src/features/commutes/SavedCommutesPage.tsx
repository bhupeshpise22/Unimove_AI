import { Calendar, CheckCircle2, ChevronDown, Plus } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  createCommute,
  getCommuteAdvice,
  listCommutes,
  logCommuteTrip,
} from '../../core/api/unimoveApi';
import { EmptyStateView } from '../../core/components/StateViews';
import { UnimoveCard } from '../../core/components/UnimoveCard';
import type { CommuteAdvice, SavedCommute } from '../../core/models/domain';
import { useAppState } from '../../core/state/AppStateContext';
import {
  readOfflineCache,
  writeOfflineCache,
} from '../../core/storage/offlineCache';

export function SavedCommutesPage() {
  const navigate = useNavigate();
  const { token, offlineMode, setPlannerDraft, markCacheSynced } =
    useAppState();
  const [commutes, setCommutes] = useState<SavedCommute[]>(
    () => readOfflineCache<SavedCommute[]>('commutes') ?? [],
  );
  const [adviceMap, setAdviceMap] = useState<Record<string, CommuteAdvice>>(
    {},
  );
  const [showAdd, setShowAdd] = useState(false);
  const [showWalkPace, setShowWalkPace] = useState(false);
  const [label, setLabel] = useState('Home → Office');
  const [deadline, setDeadline] = useState('09:30');
  const [budget, setBudget] = useState(100);
  const [logFeedback, setLogFeedback] = useState<string | null>(null);

  const loadCommutes = useCallback(async () => {
    if (offlineMode) return;
    try {
      const { commutes: list } = await listCommutes(token);
      setCommutes(list);
      writeOfflineCache('commutes', list);
      markCacheSynced();
      const adviceEntries = await Promise.all(
        list.map(
          async (c) =>
            [c.commute_id, await getCommuteAdvice(c.commute_id)] as const,
        ),
      );
      setAdviceMap(Object.fromEntries(adviceEntries));
    } catch {}
  }, [token, offlineMode, markCacheSynced]);

  useEffect(() => {
    loadCommutes();
  }, [loadCommutes]);

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    await createCommute(token, {
      label,
      origin_name: 'Kothrud Depot',
      origin_lat: 18.5074,
      origin_lon: 73.8077,
      dest_name: 'COEP Technological University',
      dest_lat: 18.5293,
      dest_lon: 73.8565,
      weekdays: [1, 2, 3, 4, 5],
      arrival_deadline_hhmm: deadline,
      max_budget_inr: budget,
      preference: 'reliable',
      reminder_minutes_before: 15,
    });
    setShowAdd(false);
    await loadCommutes();
  };

  const handleLogTrip = async (commuteId: string) => {
    await logCommuteTrip(token, commuteId, {
      weekday: 'Fri',
      actual_duration_min: 52,
      actual_fare_inr: 65,
      primary_mode: 'metro',
      on_time: true,
    });
    setLogFeedback('Saved! Your future departure times will stay accurate.');
    await loadCommutes();
  };

  const firstAdvice = commutes.length ? adviceMap[commutes[0].commute_id] : null;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">My Regular Trips</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Save once — get your best leave time every morning
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="inline-flex items-center gap-1 rounded-xl bg-[#2563EB] px-3 py-2 text-xs font-semibold text-white"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add
        </button>
      </div>

      {showAdd && (
        <UnimoveCard>
          <form onSubmit={handleAdd} className="space-y-3">
            <input
              required
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Trip name (e.g. Home to Office)"
              className="w-full rounded-xl border border-slate-200 bg-transparent px-3 py-2.5 text-sm dark:border-slate-700"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="time"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="rounded-xl border border-slate-200 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
              />
              <input
                type="number"
                value={budget}
                onChange={(e) => setBudget(Number(e.target.value))}
                className="rounded-xl border border-slate-200 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-xl bg-[#2563EB] py-2.5 text-xs font-semibold text-white"
            >
              Save Trip
            </button>
          </form>
        </UnimoveCard>
      )}

      {logFeedback && (
        <p className="flex items-center gap-1.5 rounded-xl bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-[#10B981]">
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          {logFeedback}
        </p>
      )}

      {commutes.length === 0 ? (
        <EmptyStateView
          title="No saved trips yet"
          subtitle="Add your daily office or college trip so you never have to type it again."
        />
      ) : (
        commutes.map((c) => {
          const adv = adviceMap[c.commute_id];
          return (
            <UnimoveCard key={c.commute_id} className="space-y-3 p-4">
              <div>
                <h2 className="text-base font-bold">{c.label}</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {c.origin_name} → {c.dest_name}
                </p>
              </div>

              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                  Mon–Fri · Reach by {c.arrival_deadline_hhmm}
                </span>
                <span>Budget ₹{c.max_budget_inr}</span>
              </div>

              {adv && (
                <div className="rounded-xl bg-blue-500/10 px-3 py-2 text-xs">
                  Suggested leave time today:{' '}
                  <strong className="text-[#2563EB]">
                    {adv.recommended_departure_time}
                  </strong>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleLogTrip(c.commute_id)}
                  className="rounded-xl border border-slate-200 py-2.5 text-xs font-semibold dark:border-slate-700"
                >
                  I Reached Safely
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlannerDraft((p) => ({
                      ...p,
                      originLabel: c.origin_name,
                      originLat: c.origin_lat,
                      originLon: c.origin_lon,
                      destLabel: c.dest_name,
                      destLat: c.dest_lat,
                      destLon: c.dest_lon,
                      timeMode: 'arrive_by',
                      targetTimeHhmm: c.arrival_deadline_hhmm,
                      budgetInr: c.max_budget_inr,
                    }));
                    navigate('/preferences');
                  }}
                  className="rounded-xl bg-[#2563EB] py-2.5 text-xs font-bold text-white"
                >
                  Plan Today
                </button>
              </div>
            </UnimoveCard>
          );
        })
      )}

      {/* Collapsible Personal Learning Info */}
      {firstAdvice?.personal_walk_comparison && (
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setShowWalkPace((v) => !v)}
            className="flex w-full items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-semibold dark:border-slate-800 dark:bg-[#1E293B]"
          >
            <span>How UniMove adjusts for your walking pace</span>
            <ChevronDown
              className={`h-4 w-4 transition-transform ${
                showWalkPace ? 'rotate-180' : ''
              }`}
            />
          </button>

          {showWalkPace && (
            <UnimoveCard className="divide-y divide-slate-200 text-xs dark:divide-slate-800">
              <div className="grid grid-cols-3 pb-1.5 font-semibold text-slate-500 dark:text-slate-400">
                <span>Part of trip</span>
                <span className="text-right">Average</span>
                <span className="text-right">Your pace</span>
              </div>
              {firstAdvice.personal_walk_comparison.rows.map((row) => (
                <div key={row.segment} className="grid grid-cols-3 py-1.5">
                  <span>{row.segment}</span>
                  <span className="text-right text-slate-500 dark:text-slate-400">
                    {row.generic_min} min
                  </span>
                  <span className="text-right font-bold">
                    {row.personalized_min} min
                  </span>
                </div>
              ))}
            </UnimoveCard>
          )}
        </div>
      )}
    </div>
  );
}
