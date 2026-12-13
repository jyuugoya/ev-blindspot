'use client';
import L from 'leaflet';
import { MapContainer, TileLayer, Marker, CircleMarker, Circle, Tooltip, useMapEvents, useMap } from 'react-leaflet';
import { useEffect } from 'react';

type S = { stat_id: string; name: string; lat: number; lng: number; avail: number; total: number; offline: number };
const kind = (s: S) => (s.avail > 0 ? 'good' : s.offline >= s.total ? 'off' : 'full');

// 지도 앱 스타일 핀: 빈 충전기 수를 숫자로 표시
const pin = (s: S, selected: boolean, saved: boolean) => L.divIcon({
  className: '',
  html: `<div class="pin pin-${kind(s)}${selected ? ' pin-sel' : ''}"><span style="transform:rotate(45deg)">${s.avail > 0 ? s.avail : kind(s) === 'off' ? '!' : '0'}</span>${saved ? '<i>★</i>' : ''}</div>`,
  iconSize: [30, 36], iconAnchor: [15, 34],
});

function Events({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onPick(e.latlng.lat, e.latlng.lng) });
  return null;
}
function Fly({ lat, lng, zoom }: { lat: number; lng: number; zoom?: number }) {
  const map = useMap();
  useEffect(() => { map.flyTo([lat, lng], zoom ?? Math.max(map.getZoom(), 16), { duration: 0.5 }); }, [lat, lng, zoom, map]);
  return null;
}

export default function NearMap({ origin, stations, limit, selected, savedIds, focus, onPick, onSelect }: {
  origin: { lat: number; lng: number }; stations: S[]; limit: number; selected?: string; savedIds: string[];
  focus?: { lat: number; lng: number } | null;
  onPick: (lat: number, lng: number) => void; onSelect: (id: string) => void;
}) {
  return (
    <MapContainer center={[origin.lat, origin.lng]} zoom={16} style={{ height: '100%', width: '100%' }} zoomControl={false}>
      <TileLayer attribution='&copy; OpenStreetMap' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <Events onPick={onPick} />
      <Fly lat={origin.lat} lng={origin.lng} />
      {focus && <Fly lat={focus.lat} lng={focus.lng} zoom={17} />}
      <Circle center={[origin.lat, origin.lng]} radius={limit / 1.3}
        pathOptions={{ color: '#1f3a5f', weight: 1, dashArray: '4 4', fillColor: '#1f3a5f', fillOpacity: 0.04 }} />
      <CircleMarker center={[origin.lat, origin.lng]} radius={8}
        pathOptions={{ color: '#fff', weight: 3, fillColor: '#257de0', fillOpacity: 1 }}>
        <Tooltip>출발 위치</Tooltip>
      </CircleMarker>
      {stations.map((s) => (
        <Marker key={s.stat_id} position={[s.lat, s.lng]} icon={pin(s, selected === s.stat_id, savedIds.includes(s.stat_id))}
          eventHandlers={{ click: () => onSelect(s.stat_id) }} zIndexOffset={selected === s.stat_id ? 1000 : 0}>
          <Tooltip direction="top" offset={[0, -30]}>{s.name}</Tooltip>
        </Marker>
      ))}
    </MapContainer>
  );
}
