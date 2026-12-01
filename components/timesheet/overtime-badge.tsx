import { Badge } from '@/components/ui/badge';
import { formatHoursMinutes } from '@/lib/time';

/** Shown when a week's total exceeds the user's weekly capacity. */
export function OvertimeBadge({
  totalSeconds,
  weeklyCapacityHours,
}: {
  totalSeconds: number;
  weeklyCapacityHours: number;
}) {
  const over = totalSeconds - weeklyCapacityHours * 3600;
  if (over <= 0) return null;
  return (
    <Badge
      variant="outline"
      className="border-amber-300 font-medium text-amber-700 dark:border-amber-800 dark:text-amber-400"
      title={`${formatHoursMinutes(over)} over the ${weeklyCapacityHours}h weekly capacity`}
    >
      Overtime
    </Badge>
  );
}
