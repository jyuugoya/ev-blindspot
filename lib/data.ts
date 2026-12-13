import 'server-only';
// @ts-ignore - 공통 JS 모듈
import { openDb, currentStations, loadGrid, computeBlind, inBbox, walkEstimate, WALK_LIMIT_M, WALK_M_PER_MIN, readJson, GHOST_HOURS } from './core.mjs';

export type Station = {
  stat_id: string; name: string; addr: string; lat: number; lng: number; use_time: string; stat_upd_dt: string;
  total: number; avail: number; charging: number; offline: number; ghost: number;
};

const kstHour = (ts: number) => Math.floor(ts / 3600000 + 9) % 24;

/** stat_id별 시간대(0~23시) 평균 점유율: 충전중 / (전체 - 고장) */
function hourlyOccupancy(ids: string[]) {
  if (!ids.length) return new Map<string, (number | null)[]>();
  const db = openDb();
  const rows = db.prepare(`SELECT ts, stat_id, total, charging, offline FROM snap WHERE stat_id IN (${ids.map(() => '?').join(',')})`)
    .all(...ids) as { ts: number; stat_id: string; total: number; charging: number; offline: number }[];
  const acc = new Map<string, { s: number[]; n: number[] }>();
  for (const r of rows) {
    const a = acc.get(r.stat_id) ?? { s: Array(24).fill(0), n: Array(24).fill(0) };
    acc.set(r.stat_id, a);
    const usable = r.total - r.offline;
    if (usable <= 0) continue;
    const h = kstHour(r.ts);
    a.s[h] += r.charging / usable; a.n[h]++;
  }
  const out = new Map<string, (number | null)[]>();
  for (const [id, a] of acc) out.set(id, a.s.map((v, h) => (a.n[h] ? v / a.n[h] : null)));
  return out;
}

const kstStr = (t: number) => new Date(t + 9 * 3600000).toISOString().replace(/[-:T]/g, '').slice(0, 14);
const kstParse = (t: string) => Date.UTC(+t.slice(0, 4), +t.slice(4, 6) - 1, +t.slice(6, 8), +t.slice(8, 10), +t.slice(10, 12), +t.slice(12, 14)) - 9 * 3600000;

/** 수집 시작 이후 끝난 충전 세션으로 충전기 회전율 계산 */
function turnover(ids: string[], since: number, until: number) {
  if (!ids.length || until - since < 3600000) return null;
  const db = openDb();
  const ph = ids.map(() => '?').join(',');
  const rows = db.prepare(`SELECT stat_id, start, end FROM sessions WHERE stat_id IN (${ph}) AND start >= ?`).all(...ids, kstStr(since)) as any[];
  const chargers = (db.prepare(`SELECT COUNT(*) AS n FROM chargers WHERE eligible=1 AND stat_id IN (${ph})`).get(...ids) as any).n as number;
  const days = (until - since) / 86400000;
  const hours = rows.reduce((a, r) => a + (kstParse(r.end) - kstParse(r.start)) / 3600000, 0);
  return { sessions: rows.length, chargers, days,
    perChargerDay: chargers ? rows.length / chargers / days : 0,
    avgHours: rows.length ? hours / rows.length : 0,
    utilization: chargers ? hours / (chargers * days * 24) : 0 };
}

export function ghosts(bbox?: number[]) {
  const db = openDb();
  const rows = db.prepare(`SELECT stat_id, chger_id, stat_nm, addr, lat, lng, stat, off_since FROM chargers
    WHERE eligible=1 AND stat NOT IN ('2','3') AND off_since IS NOT NULL AND off_since < ? ORDER BY off_since`)
    .all(Date.now() - GHOST_HOURS * 3600000) as any[];
  const label: Record<string, string> = { '1': '통신이상', '4': '운영중지', '5': '점검중', '9': '상태미확인' };
  return rows.filter((r) => !bbox || inBbox(r, bbox)).map((r) => ({ id: `${r.stat_id}-${r.chger_id}`, name: r.stat_nm, addr: r.addr,
    lat: r.lat, lng: r.lng, state: label[r.stat] ?? r.stat, days: Math.floor((Date.now() - r.off_since) / 86400000) }));
}

export function meta() {
  const db = openDb();
  const r = db.prepare(`SELECT MIN(ts) AS first, MAX(ts) AS last, COUNT(*) AS n FROM metric`).get() as any;
  const mock = !!db.prepare(`SELECT v FROM meta WHERE k='mock'`).get();
  const grid = loadGrid();
  return { first: r.first as number | null, last: r.last as number | null, snapshots: r.n as number, mock,
    gridPlaceholder: !!grid.placeholder, gridSource: grid.source as string, walkLimit: WALK_LIMIT_M };
}

export function nearby(lat: number, lng: number, limit = 15, savedIds: string[] = []) {
  const all = (currentStations() as Station[]).map((s) => ({ ...s, walkM: Math.round(walkEstimate(lat, lng, s.lat, s.lng)) }));
  const list = [...all].sort((a, b) => a.walkM - b.walkM).slice(0, limit);
  const savedSet = new Set(savedIds);
  const savedList = all.filter((s) => savedSet.has(s.stat_id));
  const occ = hourlyOccupancy([...new Set([...list, ...savedList].map((s) => s.stat_id))]);
  const enrich = (s: Station & { walkM: number }) => ({ ...s, walkMin: Math.round(s.walkM / WALK_M_PER_MIN), hourly: occ.get(s.stat_id) ?? Array(24).fill(null) });
  const stations = list.map(enrich);
  const saved = savedList.map(enrich);
  const withinLimit = stations.filter((s) => s.walkM <= WALK_LIMIT_M);
  return {
    origin: { lat, lng }, walkLimit: WALK_LIMIT_M, stations, saved,
    summary: {
      within: withinLimit.length,
      availWithin: withinLimit.filter((s) => s.avail > 0).length,
      nearestAvail: stations.find((s) => s.avail > 0) ?? null,
    },
  };
}

export function analysis() {
  const db = openDb();
  const grid = loadGrid();
  const stations = (currentStations() as Station[]).filter((s) => inBbox(s, grid.bbox));
  const blind = computeBlind(grid, stations);
  const series = db.prepare(`SELECT ts, blind_static, blind_live, blind_working, chargers, avail, charging, offline FROM metric ORDER BY ts`).all() as any[];
  const first = series[0]?.ts ?? Date.now(), last = series[series.length - 1]?.ts ?? Date.now();
  const ghostList = ghosts(grid.bbox);

  // 시간대별 평균 (KST)
  const hs = Array.from({ length: 24 }, () => ({ blind: 0, occ: 0, n: 0 }));
  for (const r of series) {
    const h = kstHour(r.ts), usable = r.chargers - r.offline;
    hs[h].blind += r.blind_live; hs[h].occ += usable > 0 ? r.charging / usable : 0; hs[h].n++;
  }
  const hourly = hs.map((x, h) => ({ hour: h, blindLive: x.n ? x.blind / x.n : null, occupancy: x.n ? x.occ / x.n : null, n: x.n }));

  // 공영주차장 후보지 주변 충전기 포화도
  const candidates = (readJson('data/candidates.json', []) as any[]).map((c) => {
    if (c.lat == null) return { ...c, nearby: null };
    // 선정지는 원래 사각지대라 500m 안 충전소가 거의 없음 → 가장 가까운 3곳으로 주변 포화도를 본다
    const near = stations.map((s) => ({ ...s, m: walkEstimate(c.lat, c.lng, s.lat, s.lng) }))
      .sort((a, b) => a.m - b.m).slice(0, 3);
    const occ = hourlyOccupancy(near.map((s) => s.stat_id));
    const agg = Array.from({ length: 24 }, (_, h) => {
      const v = near.map((s) => occ.get(s.stat_id)?.[h]).filter((x): x is number => x != null);
      return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
    });
    return { ...c, turnover: turnover(near.map((s) => s.stat_id), first, last), nearby: { stations: near.length,
      nearestM: Math.round(near[0]?.m ?? 0), names: near.map((s) => s.name), chargers: near.reduce((a, s) => a + s.total, 0),
      availNow: near.reduce((a, s) => a + s.avail, 0), hourly: agg } };
  });

  return {
    now: { blindStatic: blind.blindStatic, blindWorking: blind.blindWorking, blindLive: blind.blindLive,
      ghost: ghostList.length,
      hh: blind.cells.reduce((a: number, c: any) => a + c.households, 0),
      hhStatic: blind.cells.reduce((a: number, c: any) => a + (c.blindStatic ? c.households : 0), 0),
      hhWorking: blind.cells.reduce((a: number, c: any) => a + (c.blindWork ? c.households : 0), 0),
      hhLive: blind.cells.reduce((a: number, c: any) => a + (c.blindLive ? c.households : 0), 0), offline: stations.reduce((a, s) => a + s.offline, 0), stations: stations.length,
      chargers: stations.reduce((a, s) => a + s.total, 0), avail: stations.reduce((a, s) => a + s.avail, 0),
      charging: stations.reduce((a, s) => a + s.charging, 0) },
    cells: blind.cells.map((c: any) => ({ id: c.id, lat: c.lat, lng: c.lng, d: c.demand,
      s: c.blindStatic ? 3 : c.blindWork ? 2 : c.blindLive ? 1 : 0 })), // 0 지금 커버 · 1 빈 충전기 없음 · 2 고장 때문에 사각지대 · 3 원래 사각지대
    cellM: grid.cellM ?? 100, paper: grid.paper ?? null,
    stations: stations.map((s) => ({ id: s.stat_id, name: s.name, lat: s.lat, lng: s.lng, total: s.total, avail: s.avail, offline: s.offline })),
    series: series.map((r) => ({ ts: r.ts, blindLive: r.blind_live, blindStatic: r.blind_static, blindWorking: r.blind_working ?? r.blind_static })),
    ghosts: ghostList,
    turnover: turnover(stations.map((s) => s.stat_id), first, last),
    hourly, candidates,
  };
}
