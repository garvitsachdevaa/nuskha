'use client';
// Leaflet touches `window`: load only through next/dynamic with ssr: false (see RadarView).
// Encoding (dataviz rules): ONE slate sequential scale for case counts (never a rainbow), every circle
// stroked, permanent labels (readable on a projector), and a red ring only where a signal is open.
import 'leaflet/dist/leaflet.css';
import { CircleMarker, MapContainer, Popup, TileLayer, Tooltip, useMap } from 'react-leaflet';
import { useEffect } from 'react';
import { RADAR_CLUSTER_LABELS, type RadarCluster } from '@nuskha/contracts';

import { countColor, type MapCell } from './radar-scale';
const label = (c: string) => RADAR_CLUSTER_LABELS[c as RadarCluster] ?? c;

function FitBounds({ points }: { points: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (points.length === 1) map.setView(points[0]!, 11);
    else if (points.length > 1) map.fitBounds(points, { padding: [48, 48], maxZoom: 12 });
  }, [map, points]);
  return null;
}

export default function RadarMap({ cells, alerted }: { cells: MapCell[]; alerted: Set<string> }) {
  const areas = new Map<string, { areaCode: string; district: string; lat: number; lng: number; cells: MapCell[] }>();
  for (const c of cells) {
    if (c.lat === null || c.lng === null) continue;
    const key = `${c.district}|${c.areaCode}`;
    const a = areas.get(key) ?? { areaCode: c.areaCode, district: c.district, lat: c.lat, lng: c.lng, cells: [] };
    a.cells.push(c);
    areas.set(key, a);
  }
  const list = [...areas.values()].map((a) => ({ ...a, total: a.cells.reduce((s, c) => s + c.count, 0) }));
  const max = Math.max(1, ...list.map((a) => a.total));
  const points = list.map((a) => [a.lat, a.lng] as [number, number]);

  return (
    <MapContainer center={[17.05, 79.27]} zoom={10} scrollWheelZoom={false} className="h-[560px] w-full rounded-lg">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <FitBounds points={points} />
      {list.map((a) => {
        const sorted = [...a.cells].sort((x, y) => y.count - x.count);
        const isAlert = alerted.has(`${a.district}|${a.areaCode}`);
        const fill = countColor(a.total, max);
        return (
          <CircleMarker
            key={`${a.district}|${a.areaCode}`}
            center={[a.lat, a.lng]}
            radius={12 + 5 * Math.sqrt(a.total)}
            pathOptions={{ color: isAlert ? '#b42318' : '#334155', weight: isAlert ? 4 : 1.5, fillColor: fill, fillOpacity: 0.75 }}
          >
            <Tooltip permanent direction="top" offset={[0, -8]} className="!rounded-md !border-ink-300 !text-[13px] !font-semibold">
              {`${a.areaCode} · ${a.total}`}
            </Tooltip>
            <Popup>
              <strong>
                {a.areaCode}, {a.district}
              </strong>
              {isAlert && <div style={{ color: '#b42318', fontWeight: 600 }}>Open signal</div>}
              <ul style={{ margin: '4px 0 0', paddingInlineStart: 16 }}>
                {sorted.map((c) => (
                  <li key={c.cluster}>
                    {label(c.cluster)}: {c.count}
                  </li>
                ))}
              </ul>
            </Popup>
          </CircleMarker>
        );
      })}
    </MapContainer>
  );
}
