'use client';
import { MapContainer, TileLayer, CircleMarker, Circle, Tooltip, useMapEvents, useMap } from 'react-leaflet';
import { useEffect } from 'react';

type S = { stat_id: string; name: string; lat: number; lng: number; avail: number; total: number; offline: number };
const color = (s: S) => (s.avail > 0 ? 'var(--good)' : s.offline >= s.total ? 'var(--offline)' : 'var(--critical)');

function Click({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onPick(e.latlng.lat, e.latlng.lng) });
  return null;
}
function Fly({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap();
  useEffect(() => { map.flyTo([lat, lng], Math.max(map.getZoom(), 16), { duration: 0.5 }); }, [lat, lng, map]);
  return null;
}

export default function NearMap({ origin, stations, limit, selected, onPick, onSelect }: {
  origin: { lat: number; lng: number }; stations: S[]; limit: number; selected?: string;
  onPick: (lat: number, lng: number) => void; onSelect: (id: string) => void;
}) {
  return (
    <MapContainer center={[origin.lat, origin.lng]} zoom={16} className="map" style={{ height: '100%' }}>
      <TileLayer attribution='&copy; OpenStreetMap' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <Click onPick={onPick} />
      <Fly lat={origin.lat} lng={origin.lng} />
      {/* 걸어서 갈 수 있는 거리(직선 기준 근사): 보행 500m ÷ 보정계수 */}
      <Circle center={[origin.lat, origin.lng]} radius={limit / 1.3}
        pathOptions={{ color: 'var(--series-1)', weight: 1, dashArray: '4 4', fillOpacity: 0.05 }} />
      <CircleMarker center={[origin.lat, origin.lng]} radius={7}
        pathOptions={{ color: '#fff', weight: 2, fillColor: 'var(--series-1)', fillOpacity: 1 }}>
        <Tooltip>출발 위치</Tooltip>
      </CircleMarker>
      {stations.map((s) => (
        <CircleMarker key={s.stat_id} center={[s.lat, s.lng]} radius={selected === s.stat_id ? 11 : 8}
          eventHandlers={{ click: () => onSelect(s.stat_id) }}
          pathOptions={{ color: '#fff', weight: 2, fillColor: color(s), fillOpacity: 1 }}>
          <Tooltip>{s.name} · 빈 충전기 {s.avail}/{s.total}</Tooltip>
        </CircleMarker>
      ))}
    </MapContainer>
  );
}
