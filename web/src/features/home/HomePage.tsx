import {
  AlertTriangle,
  Bell,
  Compass,
  Play,
  Search,
  Ticket,
  UserCircle2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  getCommuteAdvice,
  listCommutes,
  startActiveJourney,
} from '../../core/api/unimoveApi';
import { UnimoveCard } from '../../core/components/UnimoveCard';
import type { CommuteAdvice } from '../../core/models/domain';
import { useAppState } from '../../core/state/AppStateContext';
import {
  readOfflineCache,
  writeOfflineCache,
} from '../../core/storage/offlineCache';

export function HomePage() {
  const navigate = useNavigate();
  const {
    profile,
    token,
    offlineMode,
    markCacheSynced,
    setActiveJourney,
    setSelectedJourney,
  } = useAppState();
  const [advice, setAdvice] = useState<CommuteAdvice | null>(() =>
    offlineMode ? readOfflineCache<CommuteAdvice>('home_advice') : null,
  );
  const [starting, setStarting] = useState(false);
  const [homeError, setHomeError] = useState<string | null>(null);

  useEffect(() => {
    if (offlineMode) return;
    let mounted = true;
    listCommutes(token)
      .then(async ({ commutes }) => {
        if (!mounted || commutes.length === 0) return;
        writeOfflineCache('commutes', commutes);
        const adv = await getCommuteAdvice(commutes[0].commute_id);
        if (mounted) {
          setAdvice(adv);
          writeOfflineCache('home_advice', adv);
          markCacheSynced();
        }
      })
      .catch(() => {});

    return () => {
      mounted = false;
    };
  }, [token, offlineMode, markCacheSynced]);

  const primaryJourney = advice?.recommended_journey ?? null;

  const handleStartTodayCommute = async () => {
    setHomeError(null);
    if (!primaryJourney) {
      navigate('/preferences');
      return;
    }
    setStarting(true);
    try {
      const active = await startActiveJourney(
        primaryJourney.journey_id,
        primaryJourney,
      );
      setActiveJourney(active);
      navigate('/active');
    } catch {
      try {
        const refreshed = await getCommuteAdvice(advice?.commute.commute_id ?? 'commute-home-college');
        setAdvice(refreshed);
        if (refreshed.recommended_journey) {
          const active = await startActiveJourney(
            refreshed.recommended_journey.journey_id,
            refreshed.recommended_journey,
          );
          setActiveJourney(active);
          navigate('/active');
          return;
        }
      } catch {
        setHomeError('Could not start trip. Check that backend is running on port 8000.');
      }
      setSelectedJourney(primaryJourney);
      navigate(`/journey/${primaryJourney.journey_id}`);
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Simple Header */}
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Hello, {profile.display_name}
          </p>
          <h1 className="text-2xl font-bold tracking-tight">
            Ready for your trip?
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Notifications"
            onClick={() => navigate('/notifications')}
            className="rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-[#1E293B]"
          >
            <Bell className="h-5 w-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Profile"
            onClick={() => navigate('/profile')}
            className="rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-[#1E293B]"
          >
            <UserCircle2 className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Big Friendly Search Box */}
      <button
        type="button"
        onClick={() => navigate('/search')}
        className="flex w-full items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-4 text-left text-base text-slate-500 shadow-sm hover:border-[#2563EB] dark:border-slate-800 dark:bg-[#1E293B] dark:text-slate-300"
      >
        <Search className="h-5 w-5 text-[#2563EB]" aria-hidden="true" />
        <span>Where do you want to go?</span>
      </button>

      {/* Clean Today's Trip Card */}
      <UnimoveCard variant="primary" className="space-y-4 p-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-100">
            Today&apos;s Saved Trip
          </p>
          <h2 className="mt-1 text-lg font-bold">
            {advice?.commute.label ?? 'Home → College'}
          </h2>
        </div>

        <div className="flex items-end justify-between rounded-xl bg-white/15 p-3.5">
          <div>
            <p className="text-xs text-blue-100">Best time to leave</p>
            <p className="text-3xl font-extrabold tracking-tight">
              {advice?.recommended_departure_time ?? '08:12'}
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs text-blue-100">Reaches by</p>
            <p className="text-xl font-bold">
              {advice?.expected_arrival_time ??
                primaryJourney?.arrival_time ??
                '09:00'}
            </p>
          </div>
        </div>

        <p className="text-sm text-blue-50">
          About {primaryJourney?.total_duration_min ?? 48} min · ₹
          {Math.round(primaryJourney?.estimated_fare_inr ?? 65)} · On-time by{' '}
          {advice?.commute.arrival_deadline_hhmm ?? '09:30'}
        </p>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={starting}
            onClick={handleStartTodayCommute}
            className="flex items-center justify-center gap-2 rounded-xl bg-white py-3 text-sm font-bold text-[#2563EB] hover:bg-blue-50"
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            {starting ? 'Starting...' : 'Start Trip'}
          </button>
          <button
            type="button"
            onClick={() => {
              if (primaryJourney) {
                setSelectedJourney(primaryJourney);
                navigate(`/journey/${primaryJourney.journey_id}`);
              } else {
                navigate('/preferences');
              }
            }}
            className="rounded-xl border border-white/40 py-3 text-sm font-semibold text-white hover:bg-white/10"
          >
            See Steps
          </button>
        </div>
        {homeError && (
          <p className="text-xs font-medium text-amber-200">{homeError}</p>
        )}
      </UnimoveCard>

      {/* Simple Travel Alert (only if present) */}
      {advice?.alerts && advice.alerts.length > 0 && (
        <UnimoveCard className="flex items-start gap-3 border-amber-500/40 bg-amber-500/10">
          <AlertTriangle
            className="mt-0.5 h-5 w-5 shrink-0 text-[#F59E0B]"
            aria-hidden="true"
          />
          <div className="space-y-1">
            <p className="text-sm font-bold">{advice.alerts[0].title}</p>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {advice.alerts[0].description}
            </p>
            <button
              type="button"
              onClick={() => navigate('/preferences')}
              className="text-xs font-bold text-[#2563EB]"
            >
              Check other routes →
            </button>
          </div>
        </UnimoveCard>
      )}

      {/* Helpful Shortcuts for Newcomers & Seniors */}
      <div className="grid grid-cols-2 gap-3">
        <UnimoveCard
          onClick={() => navigate('/explore')}
          className="flex items-center gap-3 py-4"
        >
          <Compass className="h-5 w-5 text-[#10B981]" aria-hidden="true" />
          <div>
            <p className="text-sm font-bold">Nearby Stops</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Metro, bus &amp; train
            </p>
          </div>
        </UnimoveCard>
        <UnimoveCard
          onClick={() => navigate('/booking')}
          className="flex items-center gap-3 py-4"
        >
          <Ticket className="h-5 w-5 text-[#2563EB]" aria-hidden="true" />
          <div>
            <p className="text-sm font-bold">Book a Ride</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Auto, cab or ticket
            </p>
          </div>
        </UnimoveCard>
      </div>

      <button
        type="button"
        onClick={() => navigate('/why-unimove')}
        className="w-full py-1 text-center text-xs font-semibold text-slate-500 hover:text-[#2563EB] dark:text-slate-400"
      >
        How UniMove differs from standard maps →
      </button>
    </div>
  );
}
