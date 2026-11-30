/** "1-0-2" → [morning, afternoon, night] counts. Anything else → [0,0,0] (never guess a dose). */
export function parseFrequency(frequency: string): [number, number, number] {
  const parts = frequency.trim().split('-');
  if (parts.length !== 3) return [0, 0, 0];
  const nums = parts.map((p) => (/^\d+(\.\d+)?$/.test(p.trim()) ? Number(p) : NaN));
  return nums.some(Number.isNaN) ? [0, 0, 0] : (nums as [number, number, number]);
}

export type Timing = 'BEFORE_FOOD' | 'AFTER_FOOD' | 'ANY';

export type DoseLabels = {
  morning: string;
  afternoon: string;
  night: string;
  beforeFood: string;
  afterFood: string;
  anyTime: string;
  /** "{n} days" with {n} placeholder. */
  days: string;
};

export const EN_DOSE_LABELS: DoseLabels = {
  morning: 'Morning',
  afternoon: 'Afternoon',
  night: 'Night',
  beforeFood: 'Before food',
  afterFood: 'After food',
  anyTime: 'Any time',
  days: '{n} days',
};

/** Plain words for the slots that are on, e.g. "Morning and night" (verify page, read-aloud). */
export function frequencyWords(frequency: string, l: DoseLabels = EN_DOSE_LABELS): string {
  const [m, a, n] = parseFrequency(frequency);
  const on = [m && l.morning, a && l.afternoon, n && l.night].filter(Boolean) as string[];
  return on.join(' · ') || frequency;
}
