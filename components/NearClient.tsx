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

  const pickStation = (id: string) => { setSel(id); setTimeout(() => document.getElementById('result')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); };
  const itemOf = (st: Station) => {
    const k = st.avail > 0 ? 'good' : st.offline >= st.total ? 'off' : 'full';
    return (
      <button key={st.stat_id} className="item" onClick={() => pickStation(st.stat_id)}>
        <div className={`count ${k}`}><b>{k === 'off' ? '–' : st.avail}</b><span>/{st.total}기</span></div>
        <div className="itemBody">
          <div className="itemName">{saved.includes(st.stat_id) && <span className="savedStar">★</span>}{st.name}</div>
          <div className="small muted">
            도보 {st.walkMin}분 · {st.walkM}m{st.walkM > (data?.walkLimit ?? 500) ? ' (7분 초과)' : ''}
            {' · '}<span className={`stateText ${k}`}>{k === 'good' ? '충전 가능' : k === 'off' ? '점검·고장' : '모두 사용 중'}</span>
          </div>
          <div className="small muted busy">{busyText(st.hourly)}</div>
        </div>
        <MiniHours values={st.hourly} nowHour={h} />
      </button>
    );
  };

  return (
    <div className="home">
      <div className="searchRow">
        <div className="searchPill">
          <svg className="sIcon" viewBox="0 0 24 24" width="18" height="18" aria-hidden><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" /><path d="m20 20-4-4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
          <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && search()}
            placeholder="주소 검색, 또는 지도를 눌러 출발 위치 선택" />
          <button onClick={search}>검색</button>
        </div>
        <button className="pill locate" onClick={locate} aria-label="내 위치">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden><circle cx="12" cy="12" r="3.5" fill="currentColor" /><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M12 1v3M12 20v3M1 12h3M20 12h3" stroke="currentColor" strokeWidth="2" /></svg>
          <span>내 위치</span>
        </button>
      </div>
      {msg && <div className="toast">{msg}</div>}

      <div className="win">
        <div className="winBar">
          <span className="winTitle">충전기 지도 <small>· 반경 {data?.walkLimit ?? 500}m (도보 7분)</small></span>
          <span className="winBtns" aria-hidden><i>–</i><i>□</i><i>×</i></span>
        </div>
        <div className="winBody">
          <NearMap origin={origin} stations={all} limit={data?.walkLimit ?? 500} selected={sel} savedIds={saved}
            focus={detail ? { lat: detail.lat, lng: detail.lng } : null}
            onPick={(lat, lng) => { setOrigin({ lat, lng }); setSel(undefined); setMsg(''); }}
            onSelect={pickStation} />
          <div className="mapLegend">
            <span><i className="dot good" />빈 충전기 수</span><span><i className="dot full" />모두 사용 중</span><span><i className="dot off" />점검·고장</span>
          </div>
          {data?.meta.mock && <div className="mockTag">개발용 가상 데이터</div>}
        </div>
      </div>

      <div className="bubble">
        <span className="bubbleTag"><i className="live" />{updated} 기준 · 10분마다 갱신</span>
        {s ? (
          <p>걸어서 7분 안에 공용 완속충전소가 <b>{s.within}곳</b> 있고, 지금 바로 쓸 수 있는 곳은 <b className="good-text">{s.availWithin}곳</b>이에요.
            {s.nearestAvail ? <> 가장 가까운 빈 충전기는 <button className="link" onClick={() => pickStation(s.nearestAvail!.stat_id)}>{s.nearestAvail.name}</button> (도보 {s.nearestAvail.walkMin}분).</> : ' 근처에 빈 충전기가 없어요. 범위를 넓혀 아래 목록을 확인해 보세요.'}</p>
        ) : <p className="muted">불러오는 중…</p>}
      </div>

      <div className="pillTabs" id="result">
        <button className={`pill ${tab === 'near' && !detail ? 'on' : ''}`} onClick={() => { setTab('near'); setSel(undefined); }}>주변 충전소</button>
        <button className={`pill ${tab === 'saved' && !detail ? 'on' : ''}`} onClick={() => { setTab('saved'); setSel(undefined); }}>★ 내 충전소 {saved.length || ''}</button>
      </div>

      {detail ? (
        <div className="card detail">
          <button className="link" onClick={() => setSel(undefined)}>← 목록으로</button>
          <div className="row" style={{ marginTop: 10 }}>
            <h2 style={{ fontSize: 20 }}>{detail.name}</h2>
            <button className={`star ${saved.includes(detail.stat_id) ? 'on' : ''}`} onClick={() => toggleSave(detail.stat_id)}
              aria-label="저장">{saved.includes(detail.stat_id) ? '★ 저장됨' : '☆ 저장'}</button>
          </div>
          <div style={{ margin: '6px 0 14px' }}><Status s={detail} /></div>
          <dl className="facts">
            <dt>도보</dt><dd>약 {detail.walkMin}분 ({detail.walkM}m)</dd>
            <dt>충전기</dt><dd>완속 {detail.total}기 · 사용 중 {detail.charging} · 고장·점검 {detail.offline}</dd>
            <dt>주소</dt><dd>{detail.addr}</dd>
            {detail.use_time && <><dt>이용시간</dt><dd>{detail.use_time}</dd></>}
          </dl>
          <a className="pill primary block" href={`https://map.kakao.com/link/to/${encodeURIComponent(detail.name)},${detail.lat},${detail.lng}`}
            target="_blank" rel="noreferrer">길찾기</a>
          <h3>시간대별 평균 사용률</h3>
          <p className="small muted" style={{ margin: '0 0 6px' }}>{busyText(detail.hourly)} · 테두리 막대가 지금 시각</p>
          <HourBars values={detail.hourly} label="사용률" highlight={h} height={150} color="var(--brand)" />
        </div>
      ) : (
        <div className="results">
          {tab === 'saved' && !saved.length && (
            <p className="muted small empty">자주 가는 충전소를 눌러 ☆ 저장하면 여기서 바로 확인할 수 있어요.</p>
          )}
          {list.map(itemOf)}
        </div>
      )}
    </div>
  );
}
