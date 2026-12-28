import { Clock } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { from12HourParts, from24HourParts, parseHHMMParts } from '../../lib/timeFormat';
import type { TimeFormat } from '../../types/models';

export interface TimeInputProps {
  value: string;
  onChange: (value: string) => void;
  timeFormat?: TimeFormat;
  size?: 'sm' | 'md';
  ariaLabel?: string;
  className?: string;
}

const HOURS_24 = Array.from({ length: 24 }, (_, i) => i);
const HOURS_12 = Array.from({ length: 12 }, (_, i) => i + 1);
const MINUTES = Array.from({ length: 60 }, (_, i) => i);

const SELECT_CLASS =
  'appearance-none bg-transparent text-inherit tabular-nums focus:outline-none cursor-pointer text-center rounded-sm hover:bg-zinc-100 dark:hover:bg-zinc-800/80 px-0.5';
const OPTION_CLASS = 'bg-white text-zinc-900 dark:bg-[#111114] dark:text-zinc-100';

export function TimeInput({
  value,
  onChange,
  timeFormat,
  size = 'md',
  ariaLabel = 'Time',
  className = '',
}: TimeInputProps) {
  const storeTimeFormat = useAppStore((s) => s.settings.timeFormat);
  const mode = timeFormat ?? storeTimeFormat;
  const parts = parseHHMMParts(value);

  const containerSize =
    size === 'sm' ? 'px-2 py-1 text-xs gap-0.5' : 'w-full px-2.5 py-1.5 text-sm gap-0.5';

  const handleHourChange = (raw: string) => {
    const num = Number(raw);
    if (mode === '12h') {
      onChange(from12HourParts(num, parts.minute, parts.period));
    } else {
      onChange(from24HourParts(num, parts.minute));
    }
  };

  const handleMinuteChange = (raw: string) => {
    const num = Number(raw);
    onChange(from24HourParts(parts.hour24, num));
  };

  const handlePeriodChange = (raw: string) => {
    const nextPeriod: 'AM' | 'PM' = raw === 'PM' ? 'PM' : 'AM';
    onChange(from12HourParts(parts.hour12, parts.minute, nextPeriod));
  };

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`inline-flex items-center rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#111114] text-zinc-900 dark:text-zinc-100 focus-within:ring-1 focus-within:ring-zinc-400 dark:focus-within:ring-zinc-600 tabular-nums transition-colors ${containerSize} ${className}`}
    >
      <select
        aria-label={`${ariaLabel} hour`}
        value={mode === '12h' ? parts.hour12 : parts.hour24}
        onChange={(e) => handleHourChange(e.target.value)}
        className={SELECT_CLASS}
      >
        {(mode === '12h' ? HOURS_12 : HOURS_24).map((h) => (
          <option key={h} value={h} className={OPTION_CLASS}>
            {mode === '12h' ? String(h) : String(h).padStart(2, '0')}
          </option>
        ))}
      </select>

      <span className="text-zinc-500 dark:text-zinc-400 select-none">:</span>

      <select
        aria-label={`${ariaLabel} minute`}
        value={parts.minute}
        onChange={(e) => handleMinuteChange(e.target.value)}
        className={SELECT_CLASS}
      >
        {MINUTES.map((m) => (
          <option key={m} value={m} className={OPTION_CLASS}>
            {String(m).padStart(2, '0')}
          </option>
        ))}
      </select>

      {mode === '12h' && (
        <select
          aria-label={`${ariaLabel} period`}
          value={parts.period}
          onChange={(e) => handlePeriodChange(e.target.value)}
          className={`${SELECT_CLASS} ml-1`}
        >
          <option value="AM" className={OPTION_CLASS}>
            AM
          </option>
          <option value="PM" className={OPTION_CLASS}>
            PM
          </option>
        </select>
      )}

      {size === 'md' && (
        <Clock
          className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400 ml-auto shrink-0 pointer-events-none"
          aria-hidden="true"
        />
      )}
    </div>
  );
}
