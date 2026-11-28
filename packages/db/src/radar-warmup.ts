// Shared by the seed (G3) and the radar tests (G8), so the test replays exactly what the demo seeds.
const DAY = 24 * 60 * 60 * 1000;

/** ISO-8601 week label, e.g. "2026-W48". */
export function isoWeek(d: Date): string {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((t.getTime() - yearStart.getTime()) / DAY + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/**
 * Demo radar warm-up, as "days ago" offsets:
 *  - current 7-day window: 5 events over the last 5 days;
 *  - each of the 4 previous 7-day windows: 3 events (baseline mean = 3).
 * Observed 5 / 3 = 1.67 < 2.0 → no alert yet; one more live case → 6 / 3 = 2.0 → alert.
 */
export function radarWarmupOffsetsDays(): number[] {
  const offsets = [0.5, 1.5, 2.5, 3.5, 4.5];
  for (let w = 1; w <= 4; w++) offsets.push(w * 7 + 1, w * 7 + 3, w * 7 + 5);
  return offsets;
}

export const WARMUP_AGE_BANDS = ['15-29', '30-44', '45-59', '5-14', '60+'] as const;
