import { ArrowUpDown, MapPin, Navigation } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { listStops } from '../../core/api/unimoveApi';
import { UnimoveCard } from '../../core/components/UnimoveCard';
import type { StopSummary } from '../../core/models/domain';
import { useAppState } from '../../core/state/AppStateContext';
import {
  readOfflineCache,
  writeOfflineCache,
} from '../../core/storage/offlineCache';

const POPULAR_PLACES = [
  { label: 'Kothrud Depot', subtitle: 'West Pune · Bus & Metro', lat: 18.5074, lon: 73.8077 },
  { label: 'COEP / Civil Court', subtitle: 'Central Pune · Metro & Bus Hub', lat: 18.5293, lon: 73.8565 },
  { label: 'Pune Railway Station', subtitle: 'Trains, Metro & Buses', lat: 18.5289, lon: 73.8745 },
  { label: 'Shivajinagar', subtitle: 'Central Bus, Rail & Metro', lat: 18.5318, lon: 73.8518 },
  { label: 'Swargate', subtitle: 'South Pune Bus & Metro Hub', lat: 18.5018, lon: 73.8636 },
  { label: 'Deccan Gymkhana', subtitle: 'FC Road / JM Road', lat: 18.5161, lon: 73.8415 },
  { label: 'Hinjewadi Phase 2', subtitle: 'IT Park · PMPML Corridor', lat: 18.5913, lon: 73.7389 },
  { label: 'Viman Nagar', subtitle: 'East Pune · Airport Road', lat: 18.5679, lon: 73.9143 },
];

export function DestinationSearchPage() {
  const navigate = useNavigate();
  const { plannerDraft, setPlannerDraft, offlineMode } = useAppState();
  const [query, setQuery] = useState('');
  const [activeField, setActiveField] = useState<'origin' | 'dest'>('dest');
  const [stops, setStops] = useState<StopSummary[]>(
    () => readOfflineCache<StopSummary[]>('pune_stops') ?? [],
  );

  useEffect(() => {
    if (offlineMode) return;
    listStops({ q: query || undefined })
      .then(({ stops: data }) => {
        setStops(data);
        if (!query) writeOfflineCache('pune_stops', data);
      })
      .catch(() => {});
  }, [query, offlineMode]);

  const applySelection = (label: string, lat: number, lon: number) => {
    setPlannerDraft((prev) =>
      activeField === 'origin'
        ? { ...prev, originLabel: label, originLat: lat, originLon: lon }
        : { ...prev, destLabel: label, destLat: lat, destLon: lon },
    );
    if (activeField === 'origin') {
      setActiveField('dest');
    } else {
      navigate('/preferences');
    }
  };

  const swapEndpoints = () => {
    setPlannerDraft((prev) => ({
      ...prev,
      originLabel: prev.destLabel,
      originLat: prev.destLat,
      originLon: prev.destLon,
      destLabel: prev.originLabel,
      destLat: prev.originLat,
      destLon: prev.originLon,
    }));
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">Choose Places</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Tap where you are starting from and going to
          </p>
        </div>
        <button
          type="button"
          onClick={swapEndpoints}
          aria-label="Swap start and destination"
          className="rounded-xl border border-slate-200 p-2.5 dark:border-slate-700"
        >
          <ArrowUpDown className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <UnimoveCard className="space-y-2.5">
        <button
          type="button"
          onClick={() => setActiveField('origin')}
          className={`flex w-full items-center gap-3 rounded-xl border px-3.5 py-3 text-left text-sm ${
            activeField === 'origin'
              ? 'border-[#2563EB] bg-blue-500/10'
              : 'border-slate-200 dark:border-slate-700'
          }`}
        >
          <Navigation className="h-4 w-4 text-[#10B981]" aria-hidden="true" />
          <span className="truncate font-semibold">
            Start: {plannerDraft.originLabel}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveField('dest')}
          className={`flex w-full items-center gap-3 rounded-xl border px-3.5 py-3 text-left text-sm ${
            activeField === 'dest'
              ? 'border-[#2563EB] bg-blue-500/10'
              : 'border-slate-200 dark:border-slate-700'
          }`}
        >
          <MapPin className="h-4 w-4 text-[#EF4444]" aria-hidden="true" />
          <span className="truncate font-semibold">
            Going to: {plannerDraft.destLabel}
          </span>
        </button>

        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Search ${activeField === 'origin' ? 'starting place' : 'destination'}...`}
          className="w-full rounded-xl border border-slate-200 bg-transparent px-3.5 py-3 text-sm dark:border-slate-700"
        />
      </UnimoveCard>

      <div className="space-y-2">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Popular Pune Places
        </h2>
        <div className="grid grid-cols-1 gap-2">
          {POPULAR_PLACES.filter((p) =>
            query ? p.label.toLowerCase().includes(query.toLowerCase()) : true,
          ).map((p) => (
            <UnimoveCard
              key={p.label}
              onClick={() => applySelection(p.label, p.lat, p.lon)}
              className="flex items-center justify-between py-3"
            >
              <div>
                <p className="text-sm font-bold">{p.label}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {p.subtitle}
                </p>
              </div>
              <span className="text-xs font-bold text-[#2563EB]">Choose</span>
            </UnimoveCard>
          ))}
        </div>
      </div>

      {query && stops.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Matching Stations &amp; Bus Stops
          </h2>
          {stops.slice(0, 6).map((s) => (
            <UnimoveCard
              key={s.stop_id}
              onClick={() => applySelection(s.name, s.lat, s.lon)}
              className="flex items-center justify-between py-3"
            >
              <span className="text-sm font-semibold">{s.name}</span>
              <span className="text-xs font-bold text-[#2563EB]">Choose</span>
            </UnimoveCard>
          ))}
        </div>
      )}

      <button
        type="button"
        onClick={() => navigate('/preferences')}
        className="w-full rounded-xl bg-[#2563EB] py-3.5 text-sm font-bold text-white hover:bg-[#1D4ED8]"
      >
        Continue
      </button>
    </div>
  );
}
