'use client';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { HourBars, MiniHours } from './Charts';

const NearMap = dynamic(() => import('./NearMap'), { ssr: false, loading: () => <div style={{ height: '100%', background: 'var(--surface-0)' }} /> });
const DEFAULT = { lat: 37.5046, lng: 126.7871 }; // 원미동 일대
const SAVE_KEY = 'ev-saved-stations';

type Station = { stat_id: string; name: string; addr: string; lat: number; lng: number; use_time: string; total: number;
  avail: number; charging: number; offline: number; walkM: number; walkMin: number; hourly: (number | null)[] };
type Resp = { stations: Station[]; saved: Station[]; walkLimit: number;
  summary: { within: number; availWithin: number; nearestAvail: Station | null };
  meta: { last: number | null; first: number | null; mock: boolean } };

const nowHour = () => Number(new Date().toLocaleString('en-US', { timeZone: 'Asia/Seoul', hour: 'numeric', hour12: false })) % 24;

function busyText(h: (number | null)[]) {
  const pts = h.map((v, i) => [i, v] as const).filter(([, v]) => v != null) as [number, number][];
  if (pts.length < 12) return '패턴 분석을 위해 데이터를 모으는 중';
  const busy = pts.filter(([, v]) => v >= 0.8).map(([i]) => i);
  const free = pts.filter(([, v]) => v <= 0.3).map(([i]) => i);
  if (!busy.length) return '하루 종일 대체로 여유';
  return `보통 ${busy[0]}~${busy[busy.length - 1] + 1}시 혼잡` + (free.length ? ` · ${free[0]}시쯤 한가` : '');
}

function Status({ s }: { s: Station }) {
  if (s.avail > 0) return <span className="badge good">✔ 빈 충전기 {s.avail}/{s.total}</span>;
  if (s.offline >= s.total) return <span className="badge off">⚠ 점검·고장</span>;
  return <span className="badge full">✖ 모두 사용 중</span>;
}

export default function NearClient() {
  const [origin, setOrigin] = useState(DEFAULT);
  const [data, setData] = useState<Resp | null>(null);
  const [sel, setSel] = useState<string>();
  const [tab, setTab] = useState<'near' | 'saved'>('near');
  const [saved, setSaved] = useState<string[]>([]);
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState('');
  const [sheet, setSheet] = useState(false); // 모바일 목록 펼침

  useEffect(() => { try { setSaved(JSON.parse(localStorage.getItem(SAVE_KEY) || '[]')); } catch {} }, []);
  const toggleSave = (id: string) => setSaved((cur) => {
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    localStorage.setItem(SAVE_KEY, JSON.stringify(next));
    return next;
  });

  const load = useCallback(async () => {
    const r = await fetch(`/api/near?lat=${origin.lat}&lng=${origin.lng}&saved=${saved.join(',')}`);
    if (r.ok) setData(await r.json());
  }, [origin, saved]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { const t = setInterval(load, 60000); return () => clearInterval(t); }, [load]);

  const locate = () => navigator.geolocation?.getCurrentPosition(
    (p) => { setOrigin({ lat: p.coords.latitude, lng: p.coords.longitude }); setSel(undefined); setMsg(''); },
    () => setMsg('위치 권한이 없어요. 지도를 눌러 위치를 정해 주세요.'));
  const search = async () => {
    if (!q.trim()) return;
    const r = await fetch(`/api/geocode?q=${encodeURIComponent(q)}`);
    if (r.status === 501) return setMsg('주소 검색 준비 중이에요. 지도를 눌러 위치를 정해 주세요.');
    const j = await r.json();
    if (j.results?.[0]) { setOrigin(j.results[0]); setSel(undefined); setMsg(''); } else setMsg('주소를 찾지 못했어요.');
  };

  const h = nowHour();
  const all = useMemo(() => {
    const m = new Map<string, Station>();
    for (const s of [...(data?.stations ?? []), ...(data?.saved ?? [])]) m.set(s.stat_id, s);
    return [...m.values()];
  }, [data]);
  const detail = all.find((s) => s.stat_id === sel);
  const list = tab === 'near' ? data?.stations ?? [] : data?.saved ?? [];
  const s = data?.summary;
  const updated = data?.meta.last ? new Date(data.meta.last).toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit' }) : '-';

  return (
    <div className="app">
      <aside className={`panel ${sheet || detail ? 'open' : ''}`}>
        <div className="grab" onClick={() => setSheet(!sheet)} />
        {detail ? (
          <div className="detail">
            <button className="link" onClick={() => setSel(undefined)}>← 목록</button>
            <div className="row" style={{ marginTop: 8 }}>
              <h2 style={{ fontSize: 19 }}>{detail.name}</h2>
              <button className={`star ${saved.includes(detail.stat_id) ? 'on' : ''}`} onClick={() => toggleSave(detail.stat_id)}
                aria-label="저장">{saved.includes(detail.stat_id) ? '★ 저장됨' : '☆ 저장'}</button>
            </div>
            <div style={{ margin: '6px 0 12px' }}><Status s={detail} /></div>
            <dl className="facts">
              <dt>도보</dt><dd>약 {detail.walkMin}분 ({detail.walkM}m)</dd>
              <dt>충전기</dt><dd>완속 {detail.total}기 · 사용 중 {detail.charging} · 고장·점검 {detail.offline}</dd>
              <dt>주소</dt><dd>{detail.addr}</dd>
              {detail.use_time && <><dt>이용시간</dt><dd>{detail.use_time}</dd></>}
            </dl>
            <a className="btn primary block" href={`https://map.kakao.com/link/to/${encodeURIComponent(detail.name)},${detail.lat},${detail.lng}`}
              target="_blank" rel="noreferrer">길찾기</a>
            <h3>시간대별 평균 사용률</h3>
            <p className="small muted" style={{ margin: '0 0 6px' }}>{busyText(detail.hourly)} · 테두리 막대가 지금 시각</p>
            <HourBars values={detail.hourly} label="사용률" highlight={h} height={150} />
          </div>
        ) : (
          <>
            <div className="tabs">
              <button className={tab === 'near' ? 'on' : ''} onClick={() => setTab('near')}>주변 충전소</button>
              <button className={tab === 'saved' ? 'on' : ''} onClick={() => setTab('saved')}>★ 내 충전소 {saved.length || ''}</button>
            </div>
            {tab === 'near' && s && (
              <div className="summary">
                걸어서 7분 안 <b>{s.within}곳</b> 중 지금 빈 곳 <b className="good-text">{s.availWithin}곳</b>
                <span className="muted small"> · {updated} 기준</span>
              </div>
            )}
            {tab === 'saved' && !saved.length && (
              <p className="muted small empty">자주 가는 충전소를 눌러 ☆ 저장하면 여기서 바로 확인할 수 있어요.</p>
            )}
            <div className="list">
              {list.map((st) => (
                <div key={st.stat_id} className="item" onClick={() => setSel(st.stat_id)}>
                  <div className="row"><b>{saved.includes(st.stat_id) ? '★ ' : ''}{st.name}</b><Status s={st} /></div>
                  <div className="row small muted" style={{ marginTop: 4 }}>
                    <span>도보 {st.walkMin}분 · {st.walkM}m{st.walkM > (data?.walkLimit ?? 500) ? ' (7분 초과)' : ''}</span>
                    <MiniHours values={st.hourly} nowHour={h} />
                  </div>
                  <div className="small muted" style={{ marginTop: 2 }}>{busyText(st.hourly)}</div>
                </div>
              ))}
            </div>
          </>
        )}
      </aside>

      <section className="mapArea">
        <NearMap origin={origin} stations={all} limit={data?.walkLimit ?? 500} selected={sel} savedIds={saved}
          focus={detail ? { lat: detail.lat, lng: detail.lng } : null}
          onPick={(lat, lng) => { setOrigin({ lat, lng }); setSel(undefined); setMsg(''); }}
          onSelect={(id) => { setSel(id); setSheet(true); }} />
        <div className="floatSearch">
          <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && search()}
            placeholder="주소 검색 또는 지도를 눌러 출발 위치 선택" />
          <button onClick={search} aria-label="검색">검색</button>
        </div>
        {msg && <div className="toast">{msg}</div>}
        <button className="fab" onClick={locate} aria-label="내 위치">◎</button>
        <div className="mapLegend">
          <span><i className="dot good" />빈 충전기 수</span><span><i className="dot full" />모두 사용 중</span>
          <span><i className="dot off" />점검·고장</span>
        </div>
        {data?.meta.mock && <div className="mockTag">개발용 가상 데이터</div>}
      </section>
    </div>
  );
}
