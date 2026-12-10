import {
  Bike,
  Bus,
  CarTaxiFront,
  Footprints,
  TrainFront,
  TramFront,
  Zap,
} from 'lucide-react';
import { TRANSPORT_MODE_LABELS, type TransportMode } from '../models/domain';

const MODE_ICONS: Record<TransportMode, typeof Bus> = {
  walk: Footprints,
  bus: Bus,
  metro: TramFront,
  rail: TrainFront,
  auto: Zap,
  cab: CarTaxiFront,
  bike_taxi: Bike,
};

interface TransportModeChipProps {
  mode: TransportMode;
  selected?: boolean;
  onClick?: () => void;
}

export function TransportModeChip({
  mode,
  selected = false,
  onClick,
}: TransportModeChipProps) {
  const Icon = MODE_ICONS[mode];

  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
        selected
          ? 'border-[#2563EB] bg-[#2563EB] text-white'
          : 'border-slate-200 bg-white text-slate-900 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-slate-600'
      }`}
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
      <span>{TRANSPORT_MODE_LABELS[mode]}</span>
    </button>
  );
}
