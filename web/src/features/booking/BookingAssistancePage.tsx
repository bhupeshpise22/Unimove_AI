import { Check, Copy, ExternalLink, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { buildProviderHandoff, listProviders } from '../../core/api/unimoveApi';
import { DataQualityBadge } from '../../core/components/DataQualityBadge';
import { UnimoveCard } from '../../core/components/UnimoveCard';
import type { HandoffResponse, ProviderInfo } from '../../core/models/domain';
import { useAppState } from '../../core/state/AppStateContext';

export function BookingAssistancePage() {
  const { plannerDraft } = useAppState();
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [handoff, setHandoff] = useState<HandoffResponse | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    listProviders()
      .then(({ providers: list }) => setProviders(list))
      .catch(() => {});
  }, []);

  const handlePrepare = async (providerCode: string) => {
    setCopied(false);
    const res = await buildProviderHandoff(providerCode, {
      origin_label: plannerDraft.originLabel,
      origin_lat: plannerDraft.originLat,
      origin_lon: plannerDraft.originLon,
      dest_label: plannerDraft.destLabel,
      dest_lat: plannerDraft.destLat,
      dest_lon: plannerDraft.destLon,
    });
    setHandoff(res);
  };

  const handleCopy = async () => {
    if (!handoff) return;
    try {
      await navigator.clipboard.writeText(handoff.copyable_summary);
      setCopied(true);
    } catch {
      setCopied(true);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold">Booking Assistance</h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          {plannerDraft.originLabel} → {plannerDraft.destLabel}
        </p>
      </div>

      <div className="flex items-center gap-2 rounded-xl bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-400">
        <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>
          Opens the official app or website with your pickup and destination ready to paste.
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        {providers.map((p) => (
          <UnimoveCard
            key={p.code}
            onClick={() => handlePrepare(p.code)}
            className="space-y-1.5 py-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold">{p.name}</span>
              <span
                className={`text-[10px] font-bold uppercase ${
                  p.is_enabled ? 'text-[#10B981]' : 'text-slate-400'
                }`}
              >
                {p.capabilities.deep_link
                  ? 'Deep Link'
                  : p.is_enabled
                    ? 'Web Handoff'
                    : 'Future'}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {p.capabilities.schedule_support
                ? 'Schedule + Fare'
                : p.capabilities.fare_estimate
                  ? 'Fare Estimate'
                  : 'External Portal'}
            </p>
          </UnimoveCard>
        ))}
      </div>

      {handoff && (
        <UnimoveCard className="space-y-3 border-[#2563EB]/40">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold">{handoff.provider_name}</h2>
            <DataQualityBadge quality={handoff.data_quality} />
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            {handoff.instructions}
          </p>
          <div className="rounded-xl bg-slate-100 p-2.5 text-xs font-mono dark:bg-slate-900">
            {handoff.copyable_summary}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 py-2.5 text-xs font-semibold dark:border-slate-700"
            >
              {copied ? (
                <Check className="h-4 w-4 text-[#10B981]" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
              {copied ? 'Copied' : 'Copy Details'}
            </button>
            {handoff.action_url && (
              <a
                href={handoff.action_url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#2563EB] py-2.5 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
              >
                <ExternalLink className="h-4 w-4" />
                Open {handoff.provider_name}
              </a>
            )}
          </div>
        </UnimoveCard>
      )}
    </div>
  );
}
