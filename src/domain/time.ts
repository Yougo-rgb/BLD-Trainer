export const MILLISECONDS_PER_MINUTE = 60_000;
export const MILLISECONDS_PER_DAY = 86_400_000;

export function startOfLocalDay(timestamp: number): number {
  const date = new Date(timestamp);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

/** Counts today and the target day; rounding absorbs 23h and 25h daylight-saving days. */
export function remainingDaysUntilDeadline(
  now: number,
  targetDate: number,
): number {
  const dayDifference = Math.round(
    (startOfLocalDay(targetDate) - startOfLocalDay(now)) / MILLISECONDS_PER_DAY,
  );
  return Math.max(1, dayDifference + 1);
}
