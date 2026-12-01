'use client';

import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  DATE_PRESET_LABELS,
  DATE_PRESETS,
  detectPreset,
  presetRange,
  type DatePreset,
  type DateRange,
} from '@/lib/reports/date-presets';
import { MAX_REPORT_RANGE_DAYS, rangeDays } from '@/lib/validations/reports';
import { isDateKey } from '@/lib/week';

/** Preset select + from/to date inputs. Editing a date switches to "Custom". */
export function DateRangePicker({
  value,
  today,
  onChange,
}: {
  value: DateRange;
  /** User-local today (`yyyy-MM-dd`). */
  today: string;
  onChange: (range: DateRange) => void;
}) {
  const preset = detectPreset(value, today);

  const setDate = (key: 'from' | 'to', v: string) => {
    if (!isDateKey(v)) return;
    let next = { ...value, [key]: v };
    // Keep the range valid: moving one end past the other drags the other along.
    if (next.from > next.to) next = { from: v, to: v };
    if (rangeDays(next.from, next.to) > MAX_REPORT_RANGE_DAYS) return;
    onChange(next);
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select
        value={preset}
        onValueChange={(p) => {
          if (p !== 'custom') onChange(presetRange(p as DatePreset, today));
        }}
      >
        <SelectTrigger className="w-36" aria-label="Date range preset">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {DATE_PRESETS.map((p) => (
            <SelectItem key={p} value={p}>
              {DATE_PRESET_LABELS[p]}
            </SelectItem>
          ))}
          <SelectItem value="custom" disabled={preset !== 'custom'}>
            {DATE_PRESET_LABELS.custom}
          </SelectItem>
        </SelectContent>
      </Select>
      <Input
        type="date"
        className="w-40"
        aria-label="From date"
        value={value.from}
        onChange={(e) => setDate('from', e.target.value)}
      />
      <span className="text-sm text-muted-foreground" aria-hidden>
        –
      </span>
      <Input
        type="date"
        className="w-40"
        aria-label="To date"
        value={value.to}
        onChange={(e) => setDate('to', e.target.value)}
      />
    </div>
  );
}
