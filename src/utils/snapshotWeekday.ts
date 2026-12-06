export const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

const STORAGE_KEY = 'vantage-snapshot-weekday';
export const DEFAULT_SNAPSHOT_WEEKDAY = 0; // Sunday

/** Read the configured snapshot weekday (0 = Sunday). Falls back to Sunday. */
export function getSnapshotWeekday(): number {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === null) return DEFAULT_SNAPSHOT_WEEKDAY;
    const day = Number(saved);
    return Number.isInteger(day) && day >= 0 && day <= 6 ? day : DEFAULT_SNAPSHOT_WEEKDAY;
  } catch {
    return DEFAULT_SNAPSHOT_WEEKDAY;
  }
}

export function setSnapshotWeekday(day: number): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(day));
  } catch {
    /* ignore storage errors */
  }
}

export function snapshotWeekdayName(day: number): string {
  return WEEKDAY_NAMES[day] ?? WEEKDAY_NAMES[DEFAULT_SNAPSHOT_WEEKDAY];
}
