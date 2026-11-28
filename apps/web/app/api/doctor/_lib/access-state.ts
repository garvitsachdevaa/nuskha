// Pure access decision (no DB), same rule as G6's canAccessCase: a non-revoked grant whose
// expiresAt + ACCESS_GRACE_MINUTES is still in the future. Records are never deleted (R11).
export type GrantLike = { expiresAt: Date; revokedAt: Date | null };
export type AccessState =
  | { state: 'ACTIVE'; expiresAt: Date }
  | { state: 'EXPIRED'; expiredAt: Date }
  | { state: 'NONE' };

export function accessStateFrom(grants: GrantLike[], now: Date, graceMinutes: number): AccessState {
  const live = grants.filter((g) => !g.revokedAt);
  if (live.length === 0) return { state: 'NONE' };
  const latest = live.reduce((a, b) => (b.expiresAt > a.expiresAt ? b : a));
  if (latest.expiresAt.getTime() + graceMinutes * 60_000 > now.getTime()) {
    return { state: 'ACTIVE', expiresAt: latest.expiresAt };
  }
  return { state: 'EXPIRED', expiredAt: latest.expiresAt };
}
