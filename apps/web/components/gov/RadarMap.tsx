'use client';
// Leaflet touches `window`: load only through next/dynamic with ssr: false (see RadarView).
import 'leaflet/dist/leaflet.css';
import { CircleMarker, MapContainer, Popup, TileLayer, Tooltip } from 'react-leaflet';
import { RADAR_CLUSTER_LABELS, type RadarCluster } from '@nuskha/contracts';

export type MapCell = { areaCode: string; district: string; lat: number | null; lng: number | null; cluster: string; count: number };

const COLORS: Record<string, string> = {
  FEVER: '#ea580c', FEVER_RASH: '#dc2626', FEVER_BLEEDING: '#7f1d1d', DIARRHOEA: '#2563eb', VOMITING: '#0891b2',
  COUGH: '#7c3aed', BREATHLESSNESS: '#c026d3', JAUNDICE: '#ca8a04', RASH: '#db2777', OTHER: '#525252',
};
export const clusterColor = (c: string) => COLORS[c] ?? '#525252';
const label = (c: string) => RADAR_CLUSTER_LABELS[c as RadarCluster] ?? c;

export default function RadarMap({ cells }: { cells: MapCell[] }) {
  // One circle per area; its size shows the total, its colour the largest cluster.
  const areas = new Map<string, { areaCode: string; district: string; lat: number; lng: number; cells: MapCell[] }>();
  for (const c of cells) {
    if (c.lat === null || c.lng === null) continue;
    const key = `${c.district}|${c.areaCode}`;
    const a = areas.get(key) ?? { areaCode: c.areaCode, district: c.district, lat: c.lat, lng: c.lng, cells: [] };
    a.cells.push(c);
    areas.set(key, a);
  }
  const list = [...areas.values()];
  const center: [number, number] = list.length
    ? [list.reduce((s, a) => s + a.lat, 0) / list.length, list.reduce((s, a) => s + a.lng, 0) / list.length]
    : [17.05, 79.27]; // Nalgonda

  return (
    <MapContainer center={center} zoom={10} scrollWheelZoom={false} className="h-96 w-full rounded-xl">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {list.map((a) => {
        const sorted = [...a.cells].sort((x, y) => y.count - x.count);
        const total = sorted.reduce((s, c) => s + c.count, 0);
        const top = sorted[0]!;
        return (
          <CircleMarker
            key={`${a.district}|${a.areaCode}`}
            center={[a.lat, a.lng]}
            radius={10 + 5 * Math.sqrt(total)}
            pathOptions={{ color: clusterColor(top.cluster), fillColor: clusterColor(top.cluster), fillOpacity: 0.35 }}
          >
            <Tooltip direction="top">{`${a.areaCode}: ${total}`}</Tooltip>
            <Popup>
              <strong>
                {a.areaCode}, {a.district}
              </strong>
              <ul style={{ margin: '4px 0 0', paddingLeft: 16 }}>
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
