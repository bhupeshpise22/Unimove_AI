import { CheckCircle2, Flag } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { submitPassengerReport } from '../../core/api/unimoveApi';
import { UnimoveCard } from '../../core/components/UnimoveCard';

export function PassengerReportPage() {
  const [category, setCategory] = useState<
    'delay' | 'crowding' | 'stop_issue' | 'fare_mismatch' | 'accessibility'
  >('delay');
  const [routeId, setRouteId] = useState('PMPML_108');
  const [delayMinutes, setDelayMinutes] = useState(8);
  const [crowdingLevel, setCrowdingLevel] = useState<
    'Low' | 'Moderate' | 'High'
  >('Moderate');
  const [note, setNote] = useState('');
  const [submittedId, setSubmittedId] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const res = await submitPassengerReport({
      category,
      route_id: routeId || null,
      delay_minutes: category === 'delay' ? delayMinutes : null,
      crowding_level: category === 'crowding' ? crowdingLevel : null,
      note,
    });
    setSubmittedId(res.report_id);
    setNote('');
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold">Passenger Reporting</h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Share genuine observed delays, crowding, or accessibility issues to
          improve commuter advisories.
        </p>
      </div>

      <UnimoveCard>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Report Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as typeof category)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-transparent px-3 py-2.5 text-sm dark:border-slate-700"
            >
              <option value="delay">Service Delay</option>
              <option value="crowding">Crowding Observation</option>
              <option value="stop_issue">Stop / Signage Issue</option>
              <option value="fare_mismatch">Fare Mismatch</option>
              <option value="accessibility">Accessibility Barrier</option>
            </select>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Route
            </label>
            <select
              value={routeId}
              onChange={(e) => setRouteId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-transparent px-3 py-2.5 text-sm dark:border-slate-700"
            >
              <option value="PMPML_108">PMPML 108 (Kothrud - Pune Station)</option>
              <option value="METRO_AQUA">Pune Metro Aqua Line</option>
              <option value="METRO_PURPLE">Pune Metro Purple Line</option>
              <option value="RAIL_EMU">Pune Suburban EMU</option>
            </select>
          </div>

          {category === 'delay' && (
            <div>
              <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Observed Delay (minutes)
              </label>
              <input
                type="number"
                min={1}
                max={120}
                value={delayMinutes}
                onChange={(e) => setDelayMinutes(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-transparent px-3 py-2.5 text-sm dark:border-slate-700"
              />
            </div>
          )}

          {category === 'crowding' && (
            <div>
              <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Observed Crowding Level
              </label>
              <select
                value={crowdingLevel}
                onChange={(e) =>
                  setCrowdingLevel(e.target.value as typeof crowdingLevel)
                }
                className="mt-1 w-full rounded-xl border border-slate-200 bg-transparent px-3 py-2.5 text-sm dark:border-slate-700"
              >
                <option value="Low">Low (Seats available)</option>
                <option value="Moderate">Moderate (Standing room)</option>
                <option value="High">High (Packed)</option>
              </select>
            </div>
          )}

          <div>
            <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Details
            </label>
            <textarea
              required
              minLength={3}
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Describe what you observed at the stop or onboard..."
              className="mt-1 w-full rounded-xl border border-slate-200 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
            />
          </div>

          <button
            type="submit"
            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#2563EB] py-3 text-sm font-semibold text-white"
          >
            <Flag className="h-4 w-4" aria-hidden="true" />
            Submit Observed Report
          </button>
        </form>
      </UnimoveCard>

      {submittedId && (
        <p className="flex items-center gap-1.5 rounded-xl bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-[#10B981]">
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          Report recorded as an observed commuter signal ({submittedId.slice(0, 8)}).
        </p>
      )}
    </div>
  );
}
