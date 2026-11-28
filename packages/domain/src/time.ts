// India Standard Time helpers (UTC+05:30, no daylight saving). Patients and officials think in IST.
export const MINUTE = 60_000;
export const DAY = 24 * 60 * MINUTE;
export const IST_OFFSET = 330 * MINUTE;

/** Midnight today in India, as a UTC Date. */
export function startOfTodayIST(now: Date = new Date()): Date {
  const ist = new Date(now.getTime() + IST_OFFSET);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()) - IST_OFFSET);
}

/** "HH:MM" of a moment in India. */
export function istHHMM(d: Date): string {
  const ist = new Date(d.getTime() + IST_OFFSET);
  return `${String(ist.getUTCHours()).padStart(2, '0')}:${String(ist.getUTCMinutes()).padStart(2, '0')}`;
}

export const isHHMM = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
export const hhmmToMinutes = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));

/** The moment `hhmm` IST on the IST day that starts at `dayStartIst` (from startOfTodayIST). */
export function istAt(dayStartIst: Date, hhmm: string): Date {
  return new Date(dayStartIst.getTime() + hhmmToMinutes(hhmm) * MINUTE);
}
