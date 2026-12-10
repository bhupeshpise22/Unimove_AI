import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  ExternalLink,
  Flag,
  LocateFixed,
  Map as MapIcon,
  PartyPopper,
  XCircle,
  Zap,
} from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  logCommuteTrip,
  sendActiveTelemetry,
  simulateReplayDelay,
  transitionActiveJourney,
} from '../../core/api/unimoveApi';
import { RouteMap } from '../../core/components/RouteMap';
import { EmptyStateView } from '../../core/components/StateViews';
import { UnimoveCard } from '../../core/components/UnimoveCard';
import {
  TRANSPORT_MODE_LABELS,
  type JourneyState,
} from '../../core/models/domain';
import { useAppState } from '../../core/state/AppStateContext';

const FRIENDLY_STATUS: Record<
  JourneyState,
  { label: string; badgeClass: string }
> = {
  planned: {
    label: 'Ready to leave',
    badgeClass: 'bg-blue-500/15 text-[#2563EB]',
  },
  walking: {
    label: 'On track · Walking',
    badgeClass: 'bg-emerald-500/15 text-[#10B981]',
  },
  waiting: {
    label: 'On track · Waiting',
    badgeClass: 'bg-emerald-500/15 text-[#10B981]',
  },
  onboard: {
    label: 'On track · Onboard',
    badgeClass: 'bg-emerald-500/15 text-[#10B981]',
  },
  transferring: {
    label: 'Changing ride',
    badgeClass: 'bg-blue-500/15 text-[#2563EB]',
  },
  disrupted: {
    label: 'Delay ahead',
    badgeClass: 'bg-amber-500/15 text-[#F59E0B]',
  },
  replanning: {
    label: 'Finding backup',
    badgeClass: 'bg-amber-500/15 text-[#F59E0B]',
  },
  completed: {
    label: 'Arrived',
    badgeClass: 'bg-emerald-500/15 text-[#10B981]',
  },
  paused: {
    label: 'Paused',
    badgeClass: 'bg-slate-500/15 text-slate-400',
  },
  cancelled: {
    label: 'Ended',
    badgeClass: 'bg-slate-500/15 text-slate-400',
  },
};

export function ActiveJourneyPage() {
  const navigate = useNavigate();
  const { activeJourney, setActiveJourney, token } = useAppState();
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [showMap, setShowMap] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!activeJourney) {
    return (
      <EmptyStateView
        title="No trip in progress"
        subtitle="Start any planned trip to follow each step and get early alerts if a ride is delayed."
        actionLabel="Plan a Trip"
        onAction={() => navigate('/preferences')}
      />
    );
  }

  const {
    journey,
    state,
    current_leg_index: curIdx,
    transfer_margin: tm,
  } = activeJourney;

  const currentLeg = journey.legs[Math.min(curIdx, journey.legs.length - 1)];
  const statusBadge = FRIENDLY_STATUS[state] ?? FRIENDLY_STATUS.onboard;
  const isRoadRide =
    currentLeg &&
    (currentLeg.mode === 'auto' ||
      currentLeg.mode === 'cab' ||
      currentLeg.mode === 'bike_taxi');

  const handleNextStep = async () => {
    setBusy(true);
    try {
      const nextIdx = curIdx + 1;
      const updated =
        nextIdx < journey.legs.length
          ? await transitionActiveJourney(
              activeJourney.journey_id,
              'onboard',
              nextIdx,
              `Moved to step ${nextIdx + 1}`,
            )
          : await transitionActiveJourney(
              activeJourney.journey_id,
              'completed',
              curIdx,
              'Arrived',
            );
      setActiveJourney(updated);
      setStatusMessage(
        updated.state === 'completed'
          ? 'Trip completed!'
          : `Moved to Step ${nextIdx + 1}.`,
      );
    } catch (err) {
      // Graceful local progression fallback if backend session restarted
      const nextIdx = curIdx + 1;
      if (nextIdx < journey.legs.length) {
        setActiveJourney({
          ...activeJourney,
          state: 'onboard',
          current_leg_index: nextIdx,
        });
        setStatusMessage(`Moved to Step ${nextIdx + 1}.`);
      } else {
        setActiveJourney({
          ...activeJourney,
          state: 'completed',
        });
        setStatusMessage(
          err instanceof Error ? 'Trip completed!' : 'Trip completed!',
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleEndTrip = async () => {
    setBusy(true);
    try {
      await transitionActiveJourney(
        activeJourney.journey_id,
        'cancelled',
        curIdx,
        'Ended by user',
      );
    } catch {
      // Ignore if already ended
    } finally {
      setActiveJourney(null);
      setBusy(false);
      navigate('/home');
    }
  };

  const handleSaveCompletedAndHome = async () => {
    setBusy(true);
    try {
      const primaryMode =
        journey.legs.find((l) => l.mode !== 'walk')?.mode ?? 'metro';
      await logCommuteTrip(token, 'commute-home-college', {
        weekday: new Date().toLocaleDateString('en-US', { weekday: 'short' }),
        actual_duration_min: journey.total_duration_min,
        actual_fare_inr: journey.estimated_fare_inr,
        primary_mode: primaryMode,
        on_time: activeJourney.simulated_delay_min === 0,
      });
    } catch {
      // Non-blocking save
    } finally {
      setActiveJourney(null);
      setBusy(false);
      navigate('/home');
    }
  };

  const handleSimulateDisruption = async () => {
    setBusy(true);
    try {
      const routeId =
        journey.legs.find((l) => l.route_id)?.route_id ?? 'PMPML_108';
      await simulateReplayDelay(activeJourney.journey_id, 15, routeId);
      const updated = await sendActiveTelemetry(activeJourney.journey_id, {
        observed_delay_min: 15,
      });
      setActiveJourney(updated);
      setStatusMessage('15-min delay simulated — see backup option below.');
    } catch (err) {
      // If session expired after server restart, guide user cleanly to re-plan or preview
      setActiveJourney({
        ...activeJourney,
        state: 'disrupted',
        simulated_delay_min: 15,
        transfer_at_risk: true,
        risk_reason:
          err instanceof Error && !err.message.includes('not found')
            ? err.message
            : '15-min delay simulated. Tap "See Backup Route (Plan B)" or restart your trip from Home.',
      });
      setStatusMessage('Delay alert activated.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Compact Header Card */}
      <UnimoveCard className="flex items-center justify-between gap-3 py-3.5">
        <div className="min-w-0">
          <span
            className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold ${statusBadge.badgeClass}`}
          >
            {statusBadge.label}
          </span>
          <p className="mt-1.5 truncate text-sm font-bold">
            {journey.origin_label} → {journey.dest_label}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Reaches
          </p>
          <p className="text-2xl font-extrabold tracking-tight">
            {activeJourney.expected_arrival_time}
          </p>
        </div>
      </UnimoveCard>

      {/* Completion State */}
      {state === 'completed' ? (
        <UnimoveCard className="space-y-3 border-emerald-500/40 bg-emerald-500/10 p-5 text-center">
          <PartyPopper
            className="mx-auto h-9 w-9 text-[#10B981]"
            aria-hidden="true"
          />
          <h2 className="text-lg font-bold">You have arrived!</h2>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            {journey.dest_label} · {journey.total_duration_min} min · ₹
            {Math.round(journey.estimated_fare_inr)}
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={handleSaveCompletedAndHome}
            className="w-full rounded-xl bg-[#10B981] py-3 text-sm font-bold text-white"
          >
            Save to Summary &amp; Go Home
          </button>
        </UnimoveCard>
      ) : (
        /* Current Active Step Card */
        currentLeg && (
          <UnimoveCard variant="primary" className="space-y-3 p-4">
            <div className="flex items-center justify-between text-xs text-blue-100">
              <span className="font-bold uppercase tracking-wider">
                Step {curIdx + 1} of {journey.legs.length} ·{' '}
                {TRANSPORT_MODE_LABELS[currentLeg.mode]}
              </span>
              <span>
                {currentLeg.departure_time}–{currentLeg.arrival_time}
              </span>
            </div>
            <p className="text-base font-bold">
              {currentLeg.from_name} → {currentLeg.to_name}
            </p>
            <p className="text-xs text-blue-100">{currentLeg.instructions}</p>

            <div
              className={`grid gap-2 ${isRoadRide ? 'grid-cols-2' : 'grid-cols-1'}`}
            >
              {isRoadRide && (
                <button
                  type="button"
                  onClick={() => navigate('/booking')}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-white/40 py-3 text-xs font-bold text-white hover:bg-white/10"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  Open Ride App
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={handleNextStep}
                className="w-full rounded-xl bg-white py-3 text-sm font-bold text-[#2563EB] hover:bg-blue-50"
              >
                {curIdx + 1 < journey.legs.length
                  ? 'Done with this step →'
                  : 'I have arrived ✓'}
              </button>
            </div>
          </UnimoveCard>
        )
      )}

      {/* Missed Connection / Delay Recovery Alert */}
      {(activeJourney.transfer_at_risk || state === 'disrupted') && (
        <UnimoveCard className="space-y-3 border-amber-500/50 bg-amber-500/10">
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              className="mt-0.5 h-5 w-5 shrink-0 text-[#F59E0B]"
              aria-hidden="true"
            />
            <div>
              <h2 className="text-sm font-bold text-[#F59E0B]">
                {tm?.at_risk
                  ? 'You might miss your next connection'
                  : 'Delay detected on your trip'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                {tm?.at_risk
                  ? `You'll reach ${tm.transfer_stop_name} around ${tm.interchange_arrival_time}, which is ${Math.abs(tm.margin_min)} min short for the ${tm.connecting_departure_time} connection.`
                  : 'A faster backup option is ready if you need to reach on time.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/recovery')}
            className="w-full rounded-xl bg-[#2563EB] py-3 text-sm font-bold text-white hover:bg-[#1D4ED8]"
          >
            See Backup Route (Plan B)
          </button>
        </UnimoveCard>
      )}

      {/* Step Checklist */}
      <UnimoveCard className="space-y-3">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Trip Steps
        </h2>
        {journey.legs.map((leg, idx) => {
          const completed = idx < curIdx || state === 'completed';
          const current = idx === curIdx && state !== 'completed';
          return (
            <div key={leg.leg_index} className="flex items-center gap-3">
              {completed ? (
                <CheckCircle2
                  className="h-5 w-5 shrink-0 text-[#10B981]"
                  aria-hidden="true"
                />
              ) : current ? (
                <LocateFixed
                  className="h-5 w-5 shrink-0 text-[#2563EB]"
                  aria-hidden="true"
                />
              ) : (
                <Circle
                  className="h-5 w-5 shrink-0 text-slate-400"
                  aria-hidden="true"
                />
              )}
              <div className="flex-1">
                <p className="text-sm font-semibold">
                  {TRANSPORT_MODE_LABELS[leg.mode]} · {leg.to_name}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {leg.departure_time} – {leg.arrival_time}
                </p>
              </div>
            </div>
          );
        })}
        <div className="flex items-center gap-3 pt-1">
          <Flag className="h-5 w-5 text-slate-400" aria-hidden="true" />
          <span className="text-sm font-medium">{journey.dest_label}</span>
        </div>
      </UnimoveCard>

      {showMap && <RouteMap heightClass="h-44" legs={journey.legs} />}

      {statusMessage && (
        <p className="text-center text-xs text-slate-500 dark:text-slate-400">
          {statusMessage}
        </p>
      )}

      {/* Action Controls: Map, End Trip, Demo Delay */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setShowMap((v) => !v)}
          className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 py-2.5 text-xs font-semibold dark:border-slate-700"
        >
          <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
          {showMap ? 'Hide Map' : 'See Map'}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={handleEndTrip}
          className="flex items-center justify-center gap-1.5 rounded-xl border border-red-500/40 py-2.5 text-xs font-semibold text-[#EF4444]"
        >
          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
          End Trip
        </button>
      </div>

      {state !== 'completed' && (
        <button
          type="button"
          disabled={busy}
          onClick={handleSimulateDisruption}
          className="flex w-full items-center justify-center gap-1.5 py-1.5 text-xs font-medium text-slate-500 hover:text-[#F59E0B] dark:text-slate-400"
        >
          <Zap className="h-3.5 w-3.5" aria-hidden="true" />
          Test Delay Alert (Demo)
        </button>
      )}
    </div>
  );
}
