import {
  Clock,
  CloudOff,
  FlaskConical,
  LineChart,
  ShieldCheck,
} from 'lucide-react';
import { DATA_QUALITY_META, type DataQuality } from '../models/domain';

const BADGE_STYLES: Record<DataQuality, string> = {
  observed:
    'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
  scheduled:
    'border-blue-500/40 bg-blue-500/15 text-blue-700 dark:text-blue-400',
  estimated:
    'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-400',
  simulated:
    'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-400',
  unavailable:
    'border-red-500/40 bg-red-500/15 text-red-700 dark:text-red-400',
};

const BADGE_ICONS: Record<DataQuality, typeof Clock> = {
  observed: ShieldCheck,
  scheduled: Clock,
  estimated: LineChart,
  simulated: FlaskConical,
  unavailable: CloudOff,
};

export function DataQualityBadge({ quality }: { quality: DataQuality }) {
  const meta = DATA_QUALITY_META[quality];
  const Icon = BADGE_ICONS[quality];

  return (
    <span
      title={meta.description}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${BADGE_STYLES[quality]}`}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}
