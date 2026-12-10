import { Accessibility, ArrowRightLeft, Clock, Info } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { getStopHub } from '../../core/api/unimoveApi';
import { DataQualityBadge } from '../../core/components/DataQualityBadge';
import {
  ErrorStateView,
  LoadingStateView,
} from '../../core/components/StateViews';
import { UnimoveCard } from '../../core/components/UnimoveCard';
import type { StopHubData } from '../../core/models/domain';
import { TRANSPORT_MODE_LABELS } from '../../core/models/domain';

export function TransportHubPage() {
  const { stopId = 'CIVIC' } = useParams();
  const navigate = useNavigate();
  const [hub, setHub] = useState<StopHubData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    getStopHub(stopId)
      .then((data) => setHub(data))
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Unable to load hub.'),
      )
      .finally(() => setLoading(false));
  }, [stopId]);

  if (loading) return <LoadingStateView message="Loading transport hub..." />;
  if (error || !hub) {
    return (
      <ErrorStateView
        message={error ?? 'Stop not found.'}
        onRetry={() => navigate('/explore')}
      />
    );
  }

  return (
    <div className="space-y-4">
      <UnimoveCard variant="primary">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase text-blue-100">
              {hub.stop.provider_code.replace('_', ' ')} • {hub.stop.stop_type}
            </p>
            <h1 className="mt-1 text-xl font-bold">{hub.stop.name}</h1>
          </div>
          {hub.stop.is_accessible && (
            <Accessibility className="h-5 w-5 text-emerald-300" />
          )}
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {hub.stop.amenities.map((a) => (
            <span
              key={a}
              className="rounded-lg bg-white/15 px-2 py-0.5 text-[11px] font-medium text-white"
            >
              {a.replace('_', ' ')}
            </span>
          ))}
        </div>
      </UnimoveCard>

      <div className="flex items-center justify-between rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs">
        <span className="flex items-center gap-1.5 text-amber-700 dark:text-amber-300">
          <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
          {hub.live_feed_note}
        </span>
        <DataQualityBadge quality={hub.live_feed_status} />
      </div>

      <div className="space-y-2">
        <h2 className="flex items-center gap-1.5 text-sm font-bold">
          <Clock className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
          Scheduled Departures
        </h2>
        {hub.departures.length === 0 ? (
          <UnimoveCard>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No scheduled departures listed in pilot timetable for this stop.
            </p>
          </UnimoveCard>
        ) : (
          hub.departures.map((dep) => (
            <UnimoveCard
              key={`${dep.trip_id}-${dep.departure_time}`}
              className="flex items-center justify-between py-3"
            >
              <div>
                <p className="text-sm font-bold">
                  {TRANSPORT_MODE_LABELS[dep.mode]} {dep.short_name}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {dep.headsign}
                </p>
              </div>
              <div className="text-right">
                <p className="text-base font-extrabold text-[#2563EB]">
                  {dep.departure_time}
                </p>
                <DataQualityBadge quality={dep.data_quality} />
              </div>
            </UnimoveCard>
          ))
        )}
      </div>

      {hub.interchanges.length > 0 && (
        <div className="space-y-2">
          <h2 className="flex items-center gap-1.5 text-sm font-bold">
            <ArrowRightLeft
              className="h-4 w-4 text-[#10B981]"
              aria-hidden="true"
            />
            Interchange Walking Links
          </h2>
          {hub.interchanges.map((link) => (
            <UnimoveCard
              key={link.to_stop_id}
              onClick={() => navigate(`/hub/${link.to_stop_id}`)}
              className="space-y-1 py-3"
            >
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold">→ {link.to_stop_name}</p>
                <span className="text-xs font-semibold text-[#10B981]">
                  {link.min_transfer_min}–{link.recommended_transfer_min} min
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {link.signage_notes}
              </p>
            </UnimoveCard>
          ))}
        </div>
      )}
    </div>
  );
}
