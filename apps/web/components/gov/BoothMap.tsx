'use client';
// Leaflet touches `window`, so this file is only ever loaded through BoothMapLoader (ssr: false).
// Pins are labelled (no hover needed), coloured by status with a word in the label, and the map fits all booths.
import 'leaflet/dist/leaflet.css';
import { useEffect } from 'react';
import { CircleMarker, MapContainer, Popup, TileLayer, Tooltip, useMap } from 'react-leaflet';

export type BoothPin = { id: string; name: string; lat: number; lng: number; status: string; sessionsToday: number; emergenciesToday: number };

export const BOOTH_STATUS_COLOR: Record<string, string> = { ONLINE: '#067647', OFFLINE: '#b42318', MAINTENANCE: '#b54708' };
const word = (s: string) => s[0] + s.slice(1).toLowerCase();

function Fit({ pts }: { pts: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (pts.length === 1) map.setView(pts[0]!, 12);
    else if (pts.length > 1) map.fitBounds(pts, { padding: [60, 60], maxZoom: 13 });
  }, [map, pts]);
  return null;
}

export default function BoothMap({ booths }: { booths: BoothPin[] }) {
  return (
    <MapContainer center={[17.38, 78.48]} zoom={7} scrollWheelZoom={false} className="h-96 w-full rounded-lg">
      <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <Fit pts={booths.map((b) => [b.lat, b.lng])} />
      {booths.map((b, i) => (
        <CircleMarker key={b.id} center={[b.lat, b.lng]} radius={10} pathOptions={{ color: '#0f1720', weight: 2, fillColor: BOOTH_STATUS_COLOR[b.status] ?? '#64707d', fillOpacity: 0.9 }}>
          <Tooltip permanent direction={i % 2 ? 'bottom' : 'top'} offset={[0, i % 2 ? 10 : -10]} className="!text-[13px] !font-semibold">
            {`${b.name} · ${word(b.status)}`}
          </Tooltip>
          <Popup>
            <strong>{b.name}</strong>
            <br />
            {word(b.status)} · {b.sessionsToday} sessions today
            {b.emergenciesToday > 0 && (
              <>
                <br />
                {b.emergenciesToday} emergencies today
              </>
            )}
          </Popup>
        </CircleMarker>
      ))}
    </MapContainer>
  );
}
