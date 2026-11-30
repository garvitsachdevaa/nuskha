// G8 tests: disease radar (R13) + alert workflow.
// DB tests use an isolated test district that replays the exact seed warm-up pattern,
// so the demo data is never touched. Skipped automatically when Postgres is unreachable.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { prisma, radarWarmupOffsetsDays, isoWeek } from '@nuskha/db';
import {
  ageBandOf,
  areaCodeOf,
  isRadarCluster,
  recordRadarEvent,
  detectAlerts,
  radarCells,
  updateAlertStatus,
  allowedAlertTransitions,
} from './radar';
import { recordConsent } from './consent';

describe('radar helpers', () => {
  it('age bands', () => {
    expect([0, 4, 5, 14, 15, 29, 30, 44, 45, 59, 60, 95].map(ageBandOf)).toEqual([
      '0-4', '0-4', '5-14', '5-14', '15-29', '15-29', '30-44', '30-44', '45-59', '45-59', '60+', '60+',
    ]);
  });
  it('area code falls back to district', () => {
    expect(areaCodeOf({ block: 'Kothapalli', district: 'Nalgonda' })).toBe('Kothapalli');
    expect(areaCodeOf({ block: null, district: 'Nalgonda' })).toBe('Nalgonda');
  });
  it('fixed cluster list', () => {
    expect(isRadarCluster('FEVER_RASH')).toBe(true);
    expect(isRadarCluster('fever rash')).toBe(false);
  });
  it('alert workflow transitions', () => {
    expect(allowedAlertTransitions('NEW')).toEqual(['UNDER_REVIEW', 'DISMISSED']);
    expect(allowedAlertTransitions('UNDER_REVIEW')).toEqual(['CONFIRMED', 'DISMISSED']);
    expect(allowedAlertTransitions('CONFIRMED')).toEqual([]);
  });
});

/** Every key anywhere in a JSON value. */
function allKeys(v: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(v)) v.forEach((x) => allKeys(x, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) (out.add(k), allKeys(x, out));
  return out;
}

const dbUp = await Promise.race([
  prisma.$queryRaw`SELECT 1`.then(() => true),
  new Promise<boolean>((r) => setTimeout(() => r(false), 3000)),
]).catch(() => false);

const tag = `G8T${Date.now()}`;
const DISTRICT = `${tag}-district`;
const BLOCK = `${tag}-block`;
const DAY = 24 * 60 * 60 * 1000;
const ids = { booth: '', session: '', alerts: [] as string[] };

describe.skipIf(!dbUp)('radar (DB)', () => {
  beforeAll(async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {}); // realtime worker may be down in CI
    const booth = await prisma.booth.create({
      data: { name: tag, siteType: 'AAM', state: 'Telangana', district: DISTRICT, block: BLOCK, lat: 17.05, lng: 79.27 },
    });
    const session = await prisma.boothSession.create({ data: { boothId: booth.id } });
    Object.assign(ids, { booth: booth.id, session: session.id });

    // Exactly what the demo seed creates for Kothapalli (G3): 5 this week, 3/week for 4 weeks.
    const now = Date.now();
    await prisma.radarEvent.createMany({
      data: radarWarmupOffsetsDays().map((d) => {
        const at = new Date(now - d * DAY);
        return {
          state: 'Telangana', district: DISTRICT, block: BLOCK, cluster: 'FEVER_RASH',
          ageBand: '30-44', sex: 'MALE' as const, week: isoWeek(at), createdAt: at,
        };
      }),
    });
    // A small cluster that must stay hidden: 4 COUGH events (< k_min 5).
    await prisma.radarEvent.createMany({
      data: [0.2, 1, 2, 3].map((d) => ({
        state: 'Telangana', district: DISTRICT, block: BLOCK, cluster: 'COUGH',
        ageBand: '60+', sex: 'FEMALE' as const, week: isoWeek(new Date(now - d * DAY)), createdAt: new Date(now - d * DAY),
      })),
    });
  });

  afterAll(async () => {
    const alerts = await prisma.radarAlert.findMany({ where: { district: DISTRICT }, select: { id: true } });
    const consents = await prisma.consent.findMany({ where: { sessionId: ids.session }, select: { id: true } });
    await prisma.auditLog.deleteMany({
      where: { entityId: { in: [...alerts.map((a) => a.id), ...consents.map((c) => c.id)] } },
    });
    await prisma.radarAlert.deleteMany({ where: { district: DISTRICT } });
    await prisma.radarEvent.deleteMany({ where: { district: DISTRICT } });
    await prisma.consent.deleteMany({ where: { sessionId: ids.session } });
    await prisma.boothSession.deleteMany({ where: { id: ids.session } });
    await prisma.booth.deleteMany({ where: { id: ids.booth } });
    await prisma.$disconnect();
    vi.restoreAllMocks();
  });

  it('seed warm-up alone does not trigger an alert (5 vs baseline 3 = 1.67x)', async () => {
    expect(await detectAlerts({ district: DISTRICT })).toHaveLength(0);
  });

  it('a cell below k_min is never returned', async () => {
    const { cells, kMin } = await radarCells({ district: DISTRICT });
    expect(kMin).toBe(5);
    expect(cells.find((c) => c.cluster === 'COUGH')).toBeUndefined(); // 4 < 5
    expect(cells.find((c) => c.cluster === 'FEVER_RASH')?.count).toBe(5);
    expect(cells.every((c) => c.count >= kMin)).toBe(true);
  });

  it('reports how much was suppressed, without revealing which cells (R13)', async () => {
    const { suppressed } = await radarCells({ district: DISTRICT });
    expect(suppressed.groups).toBeGreaterThanOrEqual(1); // the COUGH group (4 < 5)
    expect(suppressed.cases).toBeGreaterThanOrEqual(4);
  });

  it('no event is recorded without RADAR consent when a session is given (R12)', async () => {
    const skipped = await recordRadarEvent({ boothId: ids.booth, cluster: 'FEVER_RASH', age: 30, sex: 'MALE', sessionId: ids.session });
    expect(skipped).toBeNull();
  });

  it('seeded pattern + 1 new FEVER_RASH event raises the alert immediately (6 / 3 = 2.0x)', async () => {
    await recordConsent({
      sessionId: ids.session, type: 'RADAR', granted: true, language: 'te-IN', textVersion: 'v1', capturedVia: 'BUTTON',
    });
    const ev = await recordRadarEvent({ boothId: ids.booth, cluster: 'FEVER_RASH', age: 33, sex: 'FEMALE', sessionId: ids.session });
    expect(ev).not.toBeNull();
    // Area copied from the booth, never from the patient; no patient link at all.
    expect(ev).toMatchObject({ district: DISTRICT, block: BLOCK, cluster: 'FEVER_RASH', ageBand: '30-44', sex: 'FEMALE' });
    expect(Object.keys(ev!)).not.toContain('patientId');

    // No waiting for the worker's 5-minute job: recording the tipping case runs detection right away.
    const alerts = await prisma.radarAlert.findMany({ where: { district: DISTRICT } });
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ areaCode: BLOCK, cluster: 'FEVER_RASH', observed: 6, baseline: 3, ratio: 2, status: 'NEW' });
    ids.alerts.push(alerts[0]!.id);
  });

  it('detect: false records the event without running detection', async () => {
    const ev = await recordRadarEvent({ boothId: ids.booth, cluster: 'COUGH', age: 70, sex: 'MALE', detect: false });
    expect(ev).not.toBeNull();
    expect(await prisma.radarAlert.count({ where: { district: DISTRICT, cluster: 'COUGH' } })).toBe(0);
    await prisma.radarEvent.delete({ where: { id: ev!.id } }); // keep COUGH at 4 for the next tests
  });

  it('map count matches detection, even for an event stamped slightly in the future (clock skew)', async () => {
    const fever = (await radarCells({ district: DISTRICT })).cells.find((c) => c.cluster === 'FEVER_RASH');
    expect(fever?.count).toBe(6);
    const skewed = await recordRadarEvent({ boothId: ids.booth, cluster: 'COUGH', age: 70, sex: 'MALE', at: new Date(Date.now() + 40_000) });
    expect(skewed).not.toBeNull();
    const cough = (await radarCells({ district: DISTRICT })).cells.find((c) => c.cluster === 'COUGH');
    expect(cough?.count).toBe(5); // 4 seeded + 1 "future" → now visible (≥ k_min)
    // …and the immediate detection counted it too: COUGH is 5 this week vs baseline 1.
    expect(await prisma.radarAlert.count({ where: { district: DISTRICT, cluster: 'COUGH' } })).toBe(1);
  });

  it('an open alert is not raised twice', async () => {
    expect(await detectAlerts({ district: DISTRICT })).toHaveLength(0);
    expect(await detectAlerts({ district: DISTRICT })).toHaveLength(0);
    expect(await prisma.radarAlert.count({ where: { district: DISTRICT, cluster: 'FEVER_RASH' } })).toBe(1);
  });

  it('unknown clusters are stored as OTHER', async () => {
    const ev = await recordRadarEvent({ boothId: ids.booth, cluster: 'made-up', age: 2, sex: 'MALE' });
    expect(ev?.cluster).toBe('OTHER');
    expect(ev?.ageBand).toBe('0-4');
  });

  it('R13: radar cells and events contain no patient identifiers', async () => {
    const { cells } = await radarCells({ district: DISTRICT });
    const events = await prisma.radarEvent.findMany({ where: { district: DISTRICT } });
    const keys = allKeys({ cells, events });
    for (const k of ['patientId', 'patient', 'name', 'phone', 'abhaId', 'age', 'village']) {
      expect(keys.has(k), `key "${k}"`).toBe(false);
    }
  });

  it('alert review workflow: NEW → UNDER_REVIEW → CONFIRMED, audited, invalid jumps refused', async () => {
    const id = ids.alerts[0]!;
    const actor = { actorType: 'SURVEILLANCE_OFFICER', actorId: 'test-dso' };
    expect(await updateAlertStatus({ alertId: id, status: 'CONFIRMED', actor })).toEqual({ ok: false, reason: 'INVALID_TRANSITION' });
    const r1 = await updateAlertStatus({ alertId: id, status: 'UNDER_REVIEW', notes: 'Team sent to Kothapalli', actor });
    expect(r1.ok && r1.alert.status).toBe('UNDER_REVIEW');
    const r2 = await updateAlertStatus({ alertId: id, status: 'CONFIRMED', notes: 'Measles confirmed by lab', actor });
    expect(r2.ok && r2.alert.status).toBe('CONFIRMED');
    expect(r2.ok && r2.alert.notes).toMatch(/Team sent[\s\S]*Measles confirmed/);
    expect(r2.ok && r2.alert.reviewedBy).toBe('test-dso');
    expect(await updateAlertStatus({ alertId: id, status: 'DISMISSED', actor })).toEqual({ ok: false, reason: 'INVALID_TRANSITION' });
    expect(await updateAlertStatus({ alertId: 'nope', status: 'DISMISSED', actor })).toEqual({ ok: false, reason: 'NOT_FOUND' });
    const audits = await prisma.auditLog.count({ where: { entityId: id, action: 'RADAR_ALERT_STATUS' } });
    expect(audits).toBe(2);
  });
});
