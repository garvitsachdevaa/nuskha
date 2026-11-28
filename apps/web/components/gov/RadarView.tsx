'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { RADAR_CLUSTERS, RADAR_CLUSTER_LABELS, ROOMS, type SocketEvents } from '@nuskha/contracts';
import { fetchJson } from '@/lib/fetchJson';
import { useRealtime } from '@/components/useRealtime';
import type { MapCell } from './RadarMap';

const RadarMap = dynamic(() => import('./RadarMap'), {
  ssr: false,
  loading: () => <div className="flex h-96 items-center justify-center rounded-xl bg-neutral-100 text-neutral-500">Loading map…</div>,
});

type RadarResponse = { cells: MapCell[]; windowDays: number; kMin: number };
type Toast = SocketEvents['radar:alert'] & { at: number };

export function RadarView() {
  const [cluster, setCluster] = useState('');
  const [windowDays, setWindowDays] = useState(7);
  const [data, setData] = useState<RadarResponse | null>(null);
  const [error, setError] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const q = new URLSearchParams({ window: String(windowDays), ...(cluster ? { cluster } : {}) });
    void fetchJson<RadarResponse>(`/api/gov/radar?${q}`).then((r) => {
      if (cancelled) return;
      if (r.ok) {
        setData(r.data);
        setError(false);
      } else setError(true);
    });
    return () => {
      cancelled = true;
    };
  }, [cluster, windowDays, reloadKey]);

  useRealtime(ROOMS.gov, {
    'radar:alert': (p: SocketEvents['radar:alert']) => {
      setToasts((t) => [{ ...p, at: Date.now() }, ...t].slice(0, 3));
      setReloadKey((k) => k + 1); // refresh the map with the new data
    },
  });

  const select = 'rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm';

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm">
          Symptom cluster
          <select className={select} value={cluster} onChange={(e) => setCluster(e.target.value)}>
            <option value="">All clusters</option>
            {RADAR_CLUSTERS.map((c) => (
              <option key={c} value={c}>
                {RADAR_CLUSTER_LABELS[c]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Time window
          <select className={select} value={windowDays} onChange={(e) => setWindowDays(Number(e.target.value))}>
            <option value={7}>Last 7 days</option>
            <option value={14}>Last 14 days</option>
            <option value={30}>Last 30 days</option>
          </select>
        </label>
      </div>

      {error && <p className="rounded-md bg-red-50 p-3 text-sm text-red-800">Could not load radar data.</p>}

      <RadarMap cells={data?.cells ?? []} />

      <p className="text-xs text-neutral-500">
        Anonymised counts by area. Areas with fewer than {data?.kMin ?? 5} cases in a cluster are hidden to protect privacy.
      </p>

      <div className="overflow-x-auto rounded-xl border border-neutral-200">
        <table className="w-full min-w-[480px] text-left text-sm">
          <thead className="bg-neutral-50 text-xs uppercase text-neutral-500">
            <tr>
              <th className="px-3 py-2">Area</th>
              <th className="px-3 py-2">District</th>
              <th className="px-3 py-2">Cluster</th>
              <th className="px-3 py-2 text-right">Cases ({data?.windowDays ?? windowDays} days)</th>
            </tr>
          </thead>
          <tbody>
            {data && data.cells.length === 0 && (
              <tr>
                <td colSpan={4} className="px-3 py-6 text-center text-neutral-500">
                  No area has enough cases to show for this filter.
                </td>
              </tr>
            )}
            {data?.cells.map((c) => (
              <tr key={`${c.district}|${c.areaCode}|${c.cluster}`} className="border-t border-neutral-100">
                <td className="px-3 py-2 font-medium">{c.areaCode}</td>
                <td className="px-3 py-2">{c.district}</td>
                <td className="px-3 py-2">{RADAR_CLUSTER_LABELS[c.cluster as keyof typeof RADAR_CLUSTER_LABELS] ?? c.cluster}</td>
                <td className="px-3 py-2 text-right">{c.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div aria-live="assertive" className="fixed bottom-4 right-4 z-[1000] flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2">
        {toasts.map((t) => (
          <div key={t.at} role="alert" className="rounded-xl border border-red-300 bg-white p-4 shadow-lg">
            <div className="font-semibold text-red-800">⚠ New radar alert</div>
            <div className="text-sm">
              {RADAR_CLUSTER_LABELS[t.cluster as keyof typeof RADAR_CLUSTER_LABELS] ?? t.cluster} · {t.district}
            </div>
            <div className="mt-2 flex gap-3 text-sm">
              <Link href="/gov/alerts" className="font-medium underline">
                Review
              </Link>
              <button type="button" className="text-neutral-500" onClick={() => setToasts((x) => x.filter((y) => y.at !== t.at))}>
                Dismiss
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
