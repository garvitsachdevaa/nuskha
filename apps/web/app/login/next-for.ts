/** Role areas: each account's home lives in exactly one of these. */
const AREAS = ['/booth', '/doctor', '/gov', '/patient'];
const areaOf = (path: string) => AREAS.find((a) => path === a || path.startsWith(`${a}/`) || path.startsWith(`${a}?`));

export type LoginArea = 'booth' | 'doctor' | 'gov' | 'patient';

/** Which part of the service a login is for, from the page it leads to (null: e.g. /rx, any staff). */
export function loginAreaOf(next: string | null): LoginArea | null {
  const a = next ? areaOf(next) : undefined;
  return a ? (a.slice(1) as LoginArea) : null;
}

/**
 * Where to go after login. Follow `next` only when it is in the same role area as the account's
 * home (or in no role area, e.g. /rx/... or /verify/...). A `next` from another role's area would
 * bounce straight back to /login with "can't open that page", so go home instead.
 */
export function nextFor(next: string | null, home: string): string {
  if (!next) return home;
  const area = areaOf(next);
  return !area || area === areaOf(home) ? next : home;
}
