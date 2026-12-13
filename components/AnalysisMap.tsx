'use client';
import { MapContainer, TileLayer, Rectangle, CircleMarker, Tooltip } from 'react-leaflet';

export const CELL_COLORS = ['transparent', '#fbb315', '#f18a59', '#dc3c3d'];
export const CELL_LABELS = ['지금 걸어서 쓸 수 있음', '빈 충전기 없음 (모두 사용 중)', '고장·통신이상 때문에 사각지대', '원래 사각지대 (선행 연구 기준)'];

type Cell = { id: string; lat: number; lng: number; d: number; s: number };
export default function AnalysisMap({ cells, cellM, stations, ghosts, candidates, show }: {
  cells: Cell[]; cellM: number; show: boolean[];
  stations: { id: string; name: string; lat: number; lng: number; total: number; avail: number; offline: number }[];
  ghosts: { id: string; name: string; lat: number; lng: number; state: string; days: number }[];
  candidates: { name: string; lat: number | null; lng: number | null }[];
}) {
  const dLat = cellM / 111320 / 2, dLng = cellM / (111320 * Math.cos((37.5 * Math.PI) / 180)) / 2;
  return (
    <MapContainer center={[37.503, 126.775]} zoom={14} className="map" style={{ height: '100%' }} preferCanvas>
      <TileLayer attribution="&copy; OpenStreetMap" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      {cells.filter((c) => c.s > 0 && show[c.s]).map((c) => (
        <Rectangle key={c.id} bounds={[[c.lat - dLat, c.lng - dLng], [c.lat + dLat, c.lng + dLng]]}
          pathOptions={{ stroke: false, fillColor: CELL_COLORS[c.s], fillOpacity: 0.45 }}>
          <Tooltip>{CELL_LABELS[c.s]}</Tooltip>
        </Rectangle>
      ))}
      {stations.map((s) => (
        <CircleMarker key={s.id} center={[s.lat, s.lng]} radius={4}
          pathOptions={{ color: '#fff', weight: 1, fillOpacity: 1,
            fillColor: s.avail > 0 ? '#0aac23' : s.offline >= s.total ? '#9c9c9c' : '#257de0' }}>
          <Tooltip>{s.name} · 빈 {s.avail}/{s.total}{s.offline ? ` · 고장 ${s.offline}` : ''}</Tooltip>
        </CircleMarker>
      ))}
      {ghosts.map((g) => (
        <CircleMarker key={g.id} center={[g.lat, g.lng]} radius={7}
          pathOptions={{ color: '#dc3c3d', weight: 2, fillColor: '#fff', fillOpacity: 0.9, dashArray: '2 2' }}>
          <Tooltip>⚠ {g.name} · {g.state} {g.days}일째</Tooltip>
        </CircleMarker>
      ))}
      {candidates.filter((c) => c.lat != null).map((c) => (
        <CircleMarker key={c.name} center={[c.lat!, c.lng!]} radius={10}
          pathOptions={{ color: '#6a4ce2', weight: 3, fillColor: '#6a4ce2', fillOpacity: 0.25 }}>
          <Tooltip permanent direction="top">P {c.name}</Tooltip>
        </CircleMarker>
      ))}
    </MapContainer>
  );
}
