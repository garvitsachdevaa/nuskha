// OWNER: Garvit. Radar alerts review: NEW → UNDER_REVIEW → CONFIRMED / DISMISSED. Never auto-published.
import { prisma } from '@nuskha/db';
import { RADAR_CLUSTER_LABELS, type RadarCluster } from '@nuskha/contracts';
import { allowedAlertTransitions } from '@nuskha/domain';
import { AlertActions } from '@/components/gov/AlertActions';
import { requireGovPage } from '@/lib/gov';

export const dynamic = 'force-dynamic';

const BADGE: Record<string, string> = {
  NEW: 'bg-red-100 text-red-800',
  UNDER_REVIEW: 'bg-amber-100 text-amber-900',
  CONFIRMED: 'bg-red-700 text-white',
  DISMISSED: 'bg-neutral-100 text-neutral-600',
};
const STATUS_TEXT: Record<string, string> = {
  NEW: 'New',
  UNDER_REVIEW: 'Under review',
  CONFIRMED: 'Confirmed',
  DISMISSED: 'Dismissed',
};
const ORDER: Record<string, number> = { NEW: 0, UNDER_REVIEW: 1, CONFIRMED: 2, DISMISSED: 3 };

const fmt = (d: Date) =>
  d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });

export default async function AlertsPage() {
  await requireGovPage('GOV_ADMIN', 'SURVEILLANCE_OFFICER');
  const alerts = (await prisma.radarAlert.findMany({ orderBy: { createdAt: 'desc' }, take: 200 })).sort(
    (a, b) => (ORDER[a.status] ?? 9) - (ORDER[b.status] ?? 9),
  );
  const reviewerIds = [...new Set(alerts.map((a) => a.reviewedBy).filter((x): x is string => !!x))];
  const reviewers = new Map(
    (await prisma.user.findMany({ where: { id: { in: reviewerIds } }, select: { id: true, name: true } })).map((u) => [
      u.id,
      u.name,
    ]),
  );
  const open = alerts.filter((a) => a.status === 'NEW' || a.status === 'UNDER_REVIEW').length;

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-2xl font-bold">Alerts</h1>
        <p className="text-sm text-neutral-600">
          {open} open · Alerts are signals for the surveillance officer to verify. Nothing is published automatically.
        </p>
      </header>

      {alerts.length === 0 && (
        <p className="rounded-xl border border-dashed border-neutral-300 p-8 text-center text-neutral-500">
          No alerts yet. The radar checks for unusual increases every 5 minutes.
        </p>
      )}

      <ul className="flex flex-col gap-4">
        {alerts.map((a) => (
          <li key={a.id} className="flex flex-col gap-3 rounded-xl border border-neutral-200 p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="text-lg font-semibold">
                  {RADAR_CLUSTER_LABELS[a.cluster as RadarCluster] ?? a.cluster} · {a.areaCode}, {a.district}
                </div>
                <div className="text-sm text-neutral-600">
                  {a.observed} cases in {a.windowDays} days vs usual {a.baseline} ({a.ratio}× normal) · raised {fmt(a.createdAt)}
                </div>
              </div>
              <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-sm ${BADGE[a.status] ?? ''}`}>
                {STATUS_TEXT[a.status] ?? a.status}
              </span>
            </div>
            {a.notes && (
              <pre className="whitespace-pre-wrap rounded-md bg-neutral-50 p-3 font-sans text-sm text-neutral-700">{a.notes}</pre>
            )}
            {a.reviewedBy && (
              <div className="text-xs text-neutral-500">Last action by {reviewers.get(a.reviewedBy) ?? 'an officer'}</div>
            )}
            <AlertActions alertId={a.id} next={allowedAlertTransitions(a.status)} />
          </li>
        ))}
      </ul>
    </div>
  );
}
