'use client';
// Disease radar (spec §6.6): map (2/3) + rail (open signals, legend, privacy). Filters live in the URL.
// Anonymised, aggregated, k-min suppressed (R13): the privacy card says how much is hidden, so an empty
// map reads as "protected", not "broken".
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { Bell, RotateCcw, ShieldCheck } from 'lucide-react';
import { RADAR_CLUSTERS, RADAR_CLUSTER_LABELS, ROOMS, type RadarCluster } from '@nuskha/contracts';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Skeleton } from '@/components/ui/controls';
import { DataTable } from '@/components/shared/DataTable';
import { ErrorState } from '@/components/shared/states';
import { StatusPill } from '@/components/shared/status';
import { useRealtime } from '@/components/useRealtime';
import { fetchJson } from '@/lib/fetchJson';
import { fmtDateTime } from '@/lib/fmt';
import { COUNT_STEPS, type MapCell } from './radar-scale';

const RadarMap = dynamic(() => import('./RadarMap'), { ssr: false, loading: () => <Skeleton className="h-[560px] w-full" /> });

type RadarResponse = { cells: MapCell[]; windowDays: number; kMin: number; suppressed?: { groups: number; cases: number } };
type Alert = { id: string; district: string; areaCode: string; cluster: string; observed: number; baseline: number; ratio: number; status: string; createdAt: string };
const label = (c: string) => RADAR_CLUSTER_LABELS[c as RadarCluster] ?? c;

export function RadarView() {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const cluster = sp.get('cluster') ?? '';
  const windowDays = Number(sp.get('window') ?? 7);
  const [data, setData] = useState<RadarResponse | null>(null);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [error, setError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const setParam = (k: string, v: string | null) => {
    const q = new URLSearchParams(sp.toString());
    if (v) q.set(k, v);
    else q.delete(k);
    router.replace(`${pathname}${q.size ? `?${q}` : ''}`, { scroll: false });
  };

  useEffect(() => {
    let cancelled = false;
    const q = new URLSearchParams({ window: String(windowDays), ...(cluster ? { cluster } : {}) });
    void Promise.all([fetchJson<RadarResponse>(`/api/gov/radar?${q}`), fetchJson<{ alerts: Alert[] }>('/api/gov/alerts')]).then(([r, a]) => {
      if (cancelled) return;
      setError(!r.ok);
      if (r.ok) setData(r.data);
      if (a.ok) setAlerts(a.data.alerts.filter((x) => x.status === 'NEW' || x.status === 'UNDER_REVIEW'));
    });
    return () => {
      cancelled = true;
    };
  }, [cluster, windowDays, reloadKey]);

  useRealtime(ROOMS.gov, { 'radar:alert': () => setReloadKey((k) => k + 1) });

  const alerted = useMemo(() => new Set(alerts.map((a) => `${a.district}|${a.areaCode}`)), [alerts]);
  const k = data?.kMin ?? 5;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex w-56 flex-col gap-1 text-small font-medium">
          Symptom cluster
          <Select value={cluster || 'ALL'} onValueChange={(v) => setParam('cluster', v === 'ALL' ? null : v)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All clusters</SelectItem>
              {RADAR_CLUSTERS.map((c) => (
                <SelectItem key={c} value={c}>
                  {RADAR_CLUSTER_LABELS[c]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        <label className="flex w-44 flex-col gap-1 text-small font-medium">
          Time window
          <Select value={String(windowDays)} onValueChange={(v) => setParam('window', v === '7' ? null : v)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="7">Last 7 days</SelectItem>
              <SelectItem value="14">Last 14 days</SelectItem>
              <SelectItem value="30">Last 30 days</SelectItem>
            </SelectContent>
          </Select>
        </label>
        {(cluster || windowDays !== 7) && (
          <Button variant="ghost" onClick={() => router.replace(pathname, { scroll: false })}>
            <RotateCcw aria-hidden /> Reset filters
          </Button>
        )}
      </div>

      {error && <ErrorState body="Could not load radar data." onRetry={() => setReloadKey((x) => x + 1)} />}

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="overflow-hidden rounded-lg border border-border bg-card xl:col-span-2">
          <RadarMap cells={data?.cells ?? []} alerted={alerted} />
        </div>
        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Bell aria-hidden className="size-4 text-emergency" /> Open signals
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              {alerts.length === 0 ? (
                <p className="text-small text-muted-foreground">No open signals.</p>
              ) : (
                alerts.map((a) => (
                  <Link key={a.id} href="/gov/alerts" className="flex flex-col gap-0.5 rounded-md border border-emergency-border bg-emergency-bg p-3 hover:border-emergency">
                    <span className="font-semibold">
                      {label(a.cluster)} · {a.areaCode}
                    </span>
                    <span className="text-small tabular-nums">
                      {a.observed} vs usual {a.baseline} ({a.ratio}×)
                    </span>
                    <span className="text-caption text-secondary-foreground">Raised {fmtDateTime(new Date(a.createdAt))} IST</span>
                  </Link>
                ))
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Legend</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3 text-small">
              <div>
                <p className="mb-1 text-secondary-foreground">Cases in the area (darker = more)</p>
                <div className="flex overflow-hidden rounded-sm border border-ink-400" aria-hidden>
                  {COUNT_STEPS.map((c) => (
                    <span key={c} className="h-3 flex-1" style={{ background: c }} />
                  ))}
                </div>
                <div className="mt-0.5 flex justify-between text-caption text-muted-foreground">
                  <span>fewer</span>
                  <span>more</span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span aria-hidden className="size-4 rounded-full border-4 border-emergency" /> Area with an open signal
              </div>
              <p className="text-caption text-muted-foreground">Circle size also grows with cases. Labels show area · total.</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck aria-hidden className="size-4 text-success" /> Privacy
              </CardTitle>
            </CardHeader>
            <CardContent className="text-small">
              <p>Counts are anonymised and grouped by area. Groups smaller than {k} are hidden (k = {k}).</p>
              {data?.suppressed && (
                <p className="mt-2 font-medium">
                  Hidden in this view: {data.suppressed.groups} group(s), {data.suppressed.cases} case(s).
                </p>
              )}
              <p className="mt-2 text-caption text-muted-foreground">No patient-level data is shown or shared (R13).</p>
            </CardContent>
          </Card>
        </div>
      </div>

      <DataTable<MapCell>
        loading={!data}
        rows={data?.cells ?? []}
        getKey={(c) => `${c.district}|${c.areaCode}|${c.cluster}`}
        caption="Cases by area and cluster"
        empty={<p className="rounded-lg border border-dashed border-ink-300 p-6 text-center text-muted-foreground">No area has enough cases to show for this filter (groups under {k} are hidden).</p>}
        columns={[
          { key: 'area', header: 'Area', primary: true, cell: (c) => <span className="font-medium">{c.areaCode}</span> },
          { key: 'district', header: 'District', cell: (c) => c.district },
          { key: 'cluster', header: 'Cluster', cell: (c) => label(c.cluster) },
          { key: 'count', header: `Cases (${data?.windowDays ?? windowDays} days)`, align: 'end', cell: (c) => <span className="tabular-nums">{c.count}</span> },
          {
            key: 'signal',
            header: 'Signal',
            cell: (c) =>
              alerts.some((a) => a.district === c.district && a.areaCode === c.areaCode && a.cluster === c.cluster) ? (
                <StatusPill tone="emergency" icon={Bell}>
                  Open
                </StatusPill>
              ) : (
                <span className="text-muted-foreground">—</span>
              ),
          },
        ]}
      />
    </div>
  );
}
