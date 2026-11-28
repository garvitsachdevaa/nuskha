'use client';
// Leaflet touches `window`, so this file is only ever loaded through BoothMapLoader (ssr: false).
import 'leaflet/dist/leaflet.css';
import { CircleMarker, MapContainer, Popup, TileLayer } from 'react-leaflet';

export type BoothPin = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  status: string;
  sessionsToday: number;
  emergenciesToday: number;
};

const COLOR: Record<string, string> = { ONLINE: '#15803d', OFFLINE: '#b91c1c', MAINTENANCE: '#b45309' };

export default function BoothMap({ booths }: { booths: BoothPin[] }) {
  const center: [number, number] = booths.length
    ? [booths.reduce((a, b) => a + b.lat, 0) / booths.length, booths.reduce((a, b) => a + b.lng, 0) / booths.length]
    : [17.38, 78.48]; // Hyderabad
  return (
    <MapContainer center={center} zoom={booths.length ? 11 : 7} scrollWheelZoom={false} className="h-80 w-full rounded-xl">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {booths.map((b) => (
        <CircleMarker
          key={b.id}
          center={[b.lat, b.lng]}
          radius={10 + Math.min(b.sessionsToday, 20)}
          pathOptions={{ color: COLOR[b.status] ?? '#525252', fillOpacity: 0.5 }}
        >
          <Popup>
            <strong>{b.name}</strong>
            <br />
            {b.status} · {b.sessionsToday} sessions today
            {b.emergenciesToday > 0 && (
              <>
                <br />
                <span style={{ color: '#b91c1c' }}>{b.emergenciesToday} emergencies today</span>
              </>
            )}
          </Popup>
        </CircleMarker>
      ))}
    </MapContainer>
  );
}
