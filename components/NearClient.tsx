'use client';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useState } from 'react';
import { MiniHours } from './Charts';

const NearMap = dynamic(() => import('./NearMap'), { ssr: false, loading: () => <div className="map" /> });
const DEFAULT = { lat: 37.5046, lng: 126.7871 }; // 원미동 일대

type Station = { stat_id: string; name: string; addr: string; lat: number; lng: number; use_time: string; total: number;
  avail: number; charging: number; offline: number; walkM: number; walkMin: number; hourly: (number | null)[] };
type Resp = { stations: Station[]; walkLimit: number; summary: { within: number; availWithin: number; nearestAvail: Station | null };
  meta: { last: number | null; first: number | null; mock: boolean } };

const nowHour = () => Number(new Date().toLocaleString('en-US', { timeZone: 'Asia/Seoul', hour: 'numeric', hour12: false })) % 24;

function busyText(h: (number | null)[]) {
  const pts = h.map((v, i) => [i, v] as const).filter(([, v]) => v != null) as [number, number][];
  if (pts.length < 12) return '아직 패턴을 알기엔 데이터가 적어요';
  const busy = pts.filter(([, v]) => v >= 0.8).map(([i]) => i);
  const free = pts.filter(([, v]) => v <= 0.3).map(([i]) => i);
  if (!busy.length) return '하루 종일 대체로 여유 있어요';
  return `보통 ${busy[0]}시~${busy[busy.length - 1] + 1}시에 붐벼요` + (free.length ? ` · ${free[0]}시쯤이 한가해요` : '');
}

function Status({ s }: { s: Station }) {
  if (s.avail > 0) return <span className="badge good">✔ 빈 충전기 {s.avail}/{s.total}</span>;
  if (s.offline >= s.total) return <span className="badge off">⚠ 점검·고장</span>;
  return <span className="badge full">✖ 모두 사용 중 ({s.total}기)</span>;
}

export default function NearClient() {
  const [origin, setOrigin] = useState(DEFAULT);
  const [data, setData] = useState<Resp | null>(null);
  const [sel, setSel] = useState<string>();
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState('');

  const load = useCallback(async (lat: number, lng: number) => {
    const r = await fetch(`/api/near?lat=${lat}&lng=${lng}`);
    if (r.ok) setData(await r.json());
  }, []);
  useEffect(() => { load(origin.lat, origin.lng); }, [origin, load]);
  useEffect(() => { const t = setInterval(() => load(origin.lat, origin.lng), 60000); return () => clearInterval(t); }, [origin, load]);

  const locate = () => navigator.geolocation?.getCurrentPosition(
    (p) => setOrigin({ lat: p.coords.latitude, lng: p.coords.longitude }),
    () => setMsg('위치 권한이 없어요. 지도를 눌러 위치를 정해 주세요.'));
  const search = async () => {
    const r = await fetch(`/api/geocode?q=${encodeURIComponent(q)}`);
    if (r.status === 501) return setMsg('주소 검색이 아직 꺼져 있어요. 지도를 눌러 위치를 정해 주세요.');
    const j = await r.json();
    if (j.results?.[0]) { setOrigin(j.results[0]); setMsg(`📍 ${j.results[0].name}`); } else setMsg('주소를 찾지 못했어요.');
  };

  const h = nowHour();
  const s = data?.summary;
  return (
    <>
      {data?.meta.mock && <div className="banner">⚠ 개발용 가상 데이터로 표시 중이에요. 실제 충전기 정보가 아니에요.</div>}
      <section className="hero">
        <span className="eyebrow">집에 충전기가 없는 전기차 운전자를 위한</span>
        <h2>지금 걸어서 갈 수 있는 빈 공용 충전기</h2>
        <p>아파트 단지 전용·이용제한 충전기는 제외하고, 누구나 쓸 수 있는 공용 완속충전기만 보여드립니다.<br />
          환경부 실시간 상태를 10분마다 반영합니다.</p>
      </section>
      <div className="searchbar">
        <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && search()}
          placeholder="주소 입력 (예: 원미동 123) 또는 지도를 눌러 위치 선택" className="btn" style={{ cursor: 'text' }} />
        <button className="btn primary" onClick={search}>검색</button>
        <button className="btn" onClick={locate}>내 위치</button>
      </div>
      <p className="small muted" style={{ textAlign: 'center', minHeight: 18, margin: '8px 0 16px' }}>{msg}</p>

      {s && (
        <div className="tiles">
          <div className="card tile">
            <div className="label">걸어서 {data!.walkLimit}m(약 {Math.round(data!.walkLimit / 66.7)}분) 안 충전소</div>
            <div className="value">{s.within}곳</div>
            <div className="sub">그중 지금 빈 곳 {s.availWithin}곳</div>
          </div>
          <div className="card tile">
            <div className="label">가장 가까운 빈 충전기</div>
            <div className="value">{s.nearestAvail ? `도보 ${s.nearestAvail.walkMin}분` : '없음'}</div>
            <div className="sub">{s.nearestAvail ? s.nearestAvail.name : `가까운 ${data!.stations.length}곳 모두 사용 중`}</div>
          </div>
          <div className="card tile">
            <div className="label">마지막 갱신</div>
            <div className="value" style={{ fontSize: 22 }}>{data!.meta.last ? new Date(data!.meta.last).toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit' }) : '-'}</div>
            <div className="sub">10분 간격 수집</div>
          </div>
        </div>
      )}

      <div className="grid2">
        <div>
          <div className="mapwrap"><NearMap origin={origin} stations={data?.stations ?? []} limit={data?.walkLimit ?? 500} selected={sel}
            onPick={(lat, lng) => { setOrigin({ lat, lng }); setMsg(''); }} onSelect={setSel} /></div>
          <div className="legend">
            <span><i style={{ background: 'var(--good)' }} />✔ 빈 충전기 있음</span>
            <span><i style={{ background: 'var(--critical)' }} />✖ 모두 사용 중</span>
            <span><i style={{ background: 'var(--offline)' }} />⚠ 점검·고장</span>
            <span>점선 원: 걸어서 약 7분 거리</span>
          </div>
        </div>
        <div className="list">
          {data?.stations.map((st) => (
            <div key={st.stat_id} className={`item ${sel === st.stat_id ? 'sel' : ''}`} onClick={() => setSel(st.stat_id)}>
              <div className="row"><b>{st.name}</b><Status s={st} /></div>
              <div className="row small muted" style={{ marginTop: 4 }}>
                <span>도보 약 {st.walkMin}분 ({st.walkM}m){st.walkM > data.walkLimit ? ' · 7분 넘음' : ''}</span>
                <a href={`https://map.kakao.com/link/to/${encodeURIComponent(st.name)},${st.lat},${st.lng}`} target="_blank" rel="noreferrer"
                  onClick={(e) => e.stopPropagation()}>길찾기 ↗</a>
              </div>
              <div className="row small" style={{ marginTop: 8 }}>
                <span className="muted">{busyText(st.hourly)}</span>
                <MiniHours values={st.hourly} nowHour={h} />
              </div>
              <div className="small muted" style={{ marginTop: 4 }}>{st.addr}{st.use_time ? ` · ${st.use_time}` : ''}</div>
            </div>
          ))}
        </div>
      </div>
      <p className="small muted" style={{ textAlign: 'center' }}>도보 거리는 직선거리 × 1.3으로 추정했습니다. 막대 그래프는 시간대별 평균 사용률이며, 주황색 막대가 현재 시각입니다.</p>

      <div className="section-title">
        <h2>왜 만들었나요?</h2>
        <p>타 교과에서 수행한 학술 논문의 후속 작업으로, 실시간 IoT 데이터로 논문의 한계를 보완했습니다.</p>
      </div>
      <div className="context">
        <div className="card"><b>선행 연구 (타 교과 논문)</b>원미구 노후 저층주거 세대의 87.5%는 주차면이 없어 집에서 충전할 수 없습니다.
          보행망 분석 결과, 이 수요의 24.1%는 걸어서 500m 안에 이용 가능한 공용 완속충전기가 없었습니다.</div>
        <div className="card"><b>선행 연구의 한계</b>등록된 충전소 목록만으로 계산했기 때문에, 고장이나 사용 중이어서
          실제로는 쓸 수 없는 경우와 시간대별 이용 차이를 반영하지 못했습니다.</div>
        <div className="card"><b>이 서비스</b>환경부 충전기 상태 Open API를 10분마다 수집해, 시민에게는 지금 쓸 수 있는 충전기를,
          정책 관점에서는 시간에 따라 변하는 실제 사각지대를 보여줍니다. <a href="/analysis">분석 보기 →</a></div>
      </div>
    </>
  );
}
