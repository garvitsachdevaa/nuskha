// Anonymised disease radar (R13). OWNER: Garvit.
// Events carry NO patient link: area comes from the booth, plus cluster, age band, sex and ISO week.
// Alerts are never auto-published: a surveillance officer must review them.
import { prisma, isoWeek, type RadarAlert, type Sex } from '@nuskha/db';
import { RADAR_CLUSTERS, type AgeBand, type RadarCluster } from '@nuskha/contracts';
import { emitRealtime } from '@nuskha/providers';
import { hasConsent } from './consent';
import { auditLog, SYSTEM } from './audit';

const DAY = 24 * 60 * 60 * 1000;

function envNum(name: string, fallback: number): number {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}
export const radarConfig = () => ({
  windowDays: envNum('RADAR_WINDOW_DAYS', 7),
  ratioThreshold: envNum('RADAR_RATIO_THRESHOLD', 2.0),
  kMin: envNum('RADAR_K_MIN', 5),
});

export function ageBandOf(age: number | null | undefined): AgeBand | 'unknown' {
  if (age === null || age === undefined || !Number.isFinite(age)) return 'unknown';
  if (age < 5) return '0-4';
  if (age < 15) return '5-14';
  if (age < 30) return '15-29';
  if (age < 45) return '30-44';
  if (age < 60) return '45-59';
  return '60+';
}

export const isRadarCluster = (c: string): c is RadarCluster => (RADAR_CLUSTERS as readonly string[]).includes(c);

/** Area used for grouping: the block if the booth has one, else the district. */
export const areaCodeOf = (e: { block: string | null; district: string }) => e.block ?? e.district;

/**
 * Record one anonymised radar event for a submitted case (called by Dev's booth submit route, D8).
 * If `sessionId` is given, RADAR consent is checked here too (R12): without it nothing is recorded
 * and null is returned. Unknown age → "unknown" band; unknown sex → OTHER; unknown cluster → OTHER.
 *
 * Detection then runs immediately for that district (pass `detect: false` to skip), so an outbreak
 * alert appears the moment the case that tips it is submitted. The worker's 5-minute job is the backstop.
 * A detection failure never fails the event write.
 */
export async function recordRadarEvent(args: {
  boothId: string;
  cluster: string;
  age: number | null | undefined;
  sex: Sex | null | undefined;
  sessionId?: string;
  at?: Date;
  detect?: boolean;
}) {
  if (args.sessionId && !(await hasConsent({ sessionId: args.sessionId }, 'RADAR'))) return null;
  const cluster: RadarCluster = isRadarCluster(args.cluster) ? args.cluster : 'OTHER';
  const booth = await prisma.booth.findUnique({
    where: { id: args.boothId },
    select: { state: true, district: true, block: true, villageCode: true },
  });
  if (!booth) return null;
  const at = args.at ?? new Date();
  const event = await prisma.radarEvent.create({
    data: {
      state: booth.state,
      district: booth.district,
      block: booth.block,
      villageCode: booth.villageCode,
      cluster,
      ageBand: ageBandOf(args.age),
      sex: args.sex ?? 'OTHER',
      week: isoWeek(at),
      createdAt: at,
    },
  });
  if (args.detect !== false) {
    try {
      await detectAlerts({ district: booth.district });
    } catch (e) {
      console.warn('[radar] immediate detection failed (worker job will retry):', e instanceof Error ? e.message : e);
    }
  }
  return event;
}

/**
 * Outbreak detection (run every 5 minutes by the worker).
 * For each (district, area, cluster): observed = events in the last window;
 * baseline = max(1, mean of the 4 previous windows).
 * Alert when observed ≥ k_min AND observed / baseline ≥ threshold, unless an open
 * (NEW / UNDER_REVIEW) alert for the same area + cluster was raised within the last window.
 */
export async function detectAlerts(opts: { now?: Date; district?: string } = {}): Promise<RadarAlert[]> {
  const now = opts.now ?? new Date();
  const { windowDays, ratioThreshold, kMin } = radarConfig();
  const windowMs = windowDays * DAY;
  const since = new Date(now.getTime() - 5 * windowMs);

  // No upper time bound: an event stamped a few seconds "in the future" (clock skew between
  // machines/containers) still counts in the current window instead of silently vanishing.
  const events = await prisma.radarEvent.findMany({
    where: { createdAt: { gt: since }, ...(opts.district ? { district: opts.district } : {}) },
    select: { district: true, block: true, cluster: true, createdAt: true },
  });

  // key → counts per window (0 = current, 1..4 = previous)
  const groups = new Map<string, { district: string; areaCode: string; cluster: string; counts: number[] }>();
  for (const e of events) {
    const areaCode = areaCodeOf(e);
    const key = `${e.district}|${areaCode}|${e.cluster}`;
    const g = groups.get(key) ?? { district: e.district, areaCode, cluster: e.cluster, counts: [0, 0, 0, 0, 0] };
    const idx = Math.max(0, Math.floor((now.getTime() - e.createdAt.getTime()) / windowMs));
    if (idx <= 4) g.counts[idx]! += 1;
    groups.set(key, g);
  }

  const created: RadarAlert[] = [];
  for (const g of groups.values()) {
    const observed = g.counts[0]!;
    const baseline = Math.max(1, (g.counts[1]! + g.counts[2]! + g.counts[3]! + g.counts[4]!) / 4);
    const ratio = observed / baseline;
    if (observed < kMin || ratio < ratioThreshold) continue;

    const open = await prisma.radarAlert.findFirst({
      where: {
        district: g.district,
        areaCode: g.areaCode,
        cluster: g.cluster,
        status: { in: ['NEW', 'UNDER_REVIEW'] },
        createdAt: { gt: new Date(now.getTime() - windowMs) },
      },
      select: { id: true },
    });
    if (open) continue;

    const alert = await prisma.radarAlert.create({
      data: {
        district: g.district,
        areaCode: g.areaCode,
        cluster: g.cluster,
        windowDays,
        observed,
        baseline,
        ratio: Math.round(ratio * 100) / 100,
      },
    });
    await auditLog(SYSTEM, 'RADAR_ALERT_RAISED', 'RadarAlert', alert.id, { observed, baseline, ratio: alert.ratio });
    await emitRealtime('gov', 'radar:alert', { alertId: alert.id, district: alert.district, cluster: alert.cluster });
    created.push(alert);
  }
  return created;
}

export type RadarCell = {
  areaCode: string;
  district: string;
  lat: number | null;
  lng: number | null;
  cluster: string;
  count: number;
};

/**
 * Aggregated radar cells for the map (R13): counts per area + cluster over the window.
 * Any cell with count < k_min is suppressed. Location = centroid of the booths in that area.
 */
export async function radarCells(
  opts: { windowDays?: number; cluster?: string; district?: string; now?: Date } = {},
): Promise<{ cells: RadarCell[]; windowDays: number; kMin: number; suppressed: { groups: number; cases: number } }> {
  const { kMin, windowDays: defaultWindow } = radarConfig();
  const windowDays = opts.windowDays ?? defaultWindow;
  const now = opts.now ?? new Date();
  const grouped = await prisma.radarEvent.groupBy({
    by: ['district', 'block', 'cluster'],
    where: {
      createdAt: { gt: new Date(now.getTime() - windowDays * DAY) }, // no upper bound: tolerate clock skew
      ...(opts.cluster ? { cluster: opts.cluster } : {}),
      ...(opts.district ? { district: opts.district } : {}),
    },
    _count: { _all: true },
  });

  // Merge rows that share an area code (block null → district), then suppress small cells.
  const merged = new Map<string, Omit<RadarCell, 'lat' | 'lng'>>();
  for (const r of grouped) {
    const areaCode = areaCodeOf(r);
    const key = `${r.district}|${areaCode}|${r.cluster}`;
    const prev = merged.get(key);
    merged.set(key, { district: r.district, areaCode, cluster: r.cluster, count: (prev?.count ?? 0) + r._count._all });
  }
  const visible = [...merged.values()].filter((c) => c.count >= kMin);
  // R13: say how much is hidden (totals only), so an empty map reads as "private", not "broken".
  const hidden = [...merged.values()].filter((c) => c.count < kMin);
  const suppressed = { groups: hidden.length, cases: hidden.reduce((a, c) => a + c.count, 0) };

  const booths = await prisma.booth.findMany({ select: { district: true, block: true, lat: true, lng: true } });
  const centroid = (district: string, areaCode: string) => {
    const inArea = booths.filter((b) => b.district === district && areaCodeOf(b) === areaCode);
    const pool = inArea.length ? inArea : booths.filter((b) => b.district === district);
    if (!pool.length) return { lat: null, lng: null };
    return {
      lat: pool.reduce((a, b) => a + b.lat, 0) / pool.length,
      lng: pool.reduce((a, b) => a + b.lng, 0) / pool.length,
    };
  };

  const cells = visible
    .map((c) => ({ ...c, ...centroid(c.district, c.areaCode) }))
    .sort((a, b) => b.count - a.count);
  return { cells, windowDays, kMin, suppressed };
}

const NEXT_STATUS: Record<string, string[]> = {
  NEW: ['UNDER_REVIEW', 'DISMISSED'],
  UNDER_REVIEW: ['CONFIRMED', 'DISMISSED'],
  CONFIRMED: [],
  DISMISSED: [],
};

export const allowedAlertTransitions = (from: string) => NEXT_STATUS[from] ?? [];

/** Officer review workflow: NEW → UNDER_REVIEW → CONFIRMED / DISMISSED. Audited. Never auto-published. */
export async function updateAlertStatus(args: {
  alertId: string;
  status: 'UNDER_REVIEW' | 'CONFIRMED' | 'DISMISSED';
  notes?: string;
  actor: { actorType: string; actorId: string };
}): Promise<{ ok: true; alert: RadarAlert } | { ok: false; reason: 'NOT_FOUND' | 'INVALID_TRANSITION' }> {
  const alert = await prisma.radarAlert.findUnique({ where: { id: args.alertId } });
  if (!alert) return { ok: false, reason: 'NOT_FOUND' };
  if (!allowedAlertTransitions(alert.status).includes(args.status)) return { ok: false, reason: 'INVALID_TRANSITION' };

  const notes = args.notes?.trim()
    ? [alert.notes, `[${new Date().toISOString()}] ${args.status}: ${args.notes.trim()}`].filter(Boolean).join('\n')
    : alert.notes;
  const updated = await prisma.radarAlert.update({
    where: { id: alert.id },
    data: { status: args.status, reviewedBy: args.actor.actorId, notes },
  });
  await auditLog(args.actor, 'RADAR_ALERT_STATUS', 'RadarAlert', alert.id, {
    from: alert.status,
    to: args.status,
  });
  return { ok: true, alert: updated };
}
