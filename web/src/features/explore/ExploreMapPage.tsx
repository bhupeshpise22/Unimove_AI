import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { listStops } from '../../core/api/unimoveApi';
import { DataQualityBadge } from '../../core/components/DataQualityBadge';
import { RouteMap } from '../../core/components/RouteMap';
import { TransportModeChip } from '../../core/components/TransportModeChip';
import { UnimoveCard } from '../../core/components/UnimoveCard';
import type { StopSummary, TransportMode } from '../../core/models/domain';
import { useAppState } from '../../core/state/AppStateContext';
import { readOfflineCache, writeOfflineCache } from '../../core/storage/offlineCache';

const EXPLORE_MODES: (TransportMode | 'all')[] = ['all', 'metro', 'bus', 'rail'];

export function ExploreMapPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { offlineMode } = useAppState();
  const initialMode = (searchParams.get('mode') as TransportMode | null) ?? 'all';
  const [modeFilter, setModeFilter] = useState<TransportMode | 'all'>(initialMode);
  const [stops, setStops] = useState<StopSummary[]>(
    () => readOfflineCache<StopSummary[]>('pune_stops') ?? [],
  );

  useEffect(() => {
    if (offlineMode) return;
    listStops({ mode: modeFilter === 'all' ? undefined : modeFilter })
      .then(({ stops: list }) => {
        setStops(list);
        if (modeFilter === 'all') writeOfflineCache('pune_stops', list);
      })
      .catch(() => {});
  }, [modeFilter, offlineMode]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold">Explore Pune Transit</h1>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Tap any station or bus stop to inspect scheduled departures &amp;
          interchanges.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {EXPLORE_MODES.map((m) =>
          m === 'all' ? (
            <button
              key="all"
              type="button"
              onClick={() => setModeFilter('all')}
              className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                modeFilter === 'all'
                  ? 'border-[#2563EB] bg-[#2563EB] text-white'
                  : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800'
              }`}
            >
              All Modes
            </button>
          ) : (
            <TransportModeChip
              key={m}
              mode={m}
              selected={modeFilter === m}
              onClick={() => setModeFilter(m)}
            />
          ),
        )}
      </div>

      <RouteMap
        heightClass="h-60"
        stops={stops}
        onStopSelect={(stop) => navigate(`/hub/${stop.stop_id}`)}
      />

      <div className="space-y-2">
        {stops.map((stop) => (
          <UnimoveCard
            key={stop.stop_id}
            onClick={() => navigate(`/hub/${stop.stop_id}`)}
            className="flex items-center justify-between gap-2 py-3"
          >
            <div>
              <p className="text-sm font-semibold">{stop.name}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {stop.provider_code.replace('_', ' ').toUpperCase()} •{' '}
                {stop.is_accessible ? 'Accessible' : 'Standard access'}
              </p>
            </div>
            <DataQualityBadge quality={stop.data_quality} />
          </UnimoveCard>
        ))}
      </div>
    </div>
  );
}
