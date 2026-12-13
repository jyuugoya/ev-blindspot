// 수집기(scripts/collect.mjs)와 웹(Next.js)이 함께 쓰는 공통 로직.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export const ROOT = process.cwd();
export const DB_PATH = process.env.DB_PATH || path.join(ROOT, 'data', 'ev.db');

// 논문 설정값
export const WALK_LIMIT_M = Number(process.env.WALK_LIMIT_M || 500); // 보행 임계거리 S
export const DETOUR = Number(process.env.DETOUR || 1.3); // 보행망 데이터가 없을 때 직선거리 → 보행거리 보정계수
export const WALK_M_PER_MIN = 4000 / 60; // 보행속도 4km/h

// 충전기 상태 코드 (환경부 API)
// 24시간 넘게 고장·통신이상·점검 상태면 '유령 충전기'
export const GHOST_HOURS = Number(process.env.GHOST_HOURS || 24);
export const STAT = { COMM_ERR: '1', AVAILABLE: '2', CHARGING: '3', STOPPED: '4', CHECKING: '5', UNKNOWN: '9' };

// 논문 기준: 이용제한 없음 + 공동주택시설(H0, 아파트 단지 내) 아님 + 완속(02 AC완속, 08 DC콤보 완속)
export const SLOW_TYPES = new Set(['02', '08']);
export function isEligible(c) {
  return c.limit_yn !== 'Y' && c.kind !== 'H0' && SLOW_TYPES.has(String(c.chger_type).padStart(2, '0'));
}

let _db;
export function openDb() {
  if (_db) return _db;
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  _db = new DatabaseSync(DB_PATH);
  _db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS chargers (
      stat_id TEXT, chger_id TEXT, stat_nm TEXT, addr TEXT, lat REAL, lng REAL,
      chger_type TEXT, output TEXT, limit_yn TEXT, limit_detail TEXT, kind TEXT, kind_detail TEXT,
      zscode TEXT, use_time TEXT, stat TEXT, stat_upd_dt TEXT, eligible INTEGER, updated_at INTEGER,
      last_tsdt TEXT, last_tedt TEXT, now_tsdt TEXT, off_since INTEGER,
      PRIMARY KEY (stat_id, chger_id)
    );
    CREATE TABLE IF NOT EXISTS snap (
      ts INTEGER, stat_id TEXT, total INTEGER, avail INTEGER, charging INTEGER, offline INTEGER,
      PRIMARY KEY (ts, stat_id)
    );
    CREATE INDEX IF NOT EXISTS snap_stat ON snap(stat_id, ts);
    CREATE TABLE IF NOT EXISTS metric (
      ts INTEGER PRIMARY KEY, blind_static REAL, blind_live REAL,
      stations INTEGER, chargers INTEGER, avail INTEGER, charging INTEGER, offline INTEGER,
      blind_working REAL
    );
    -- 충전 세션 (API의 마지막 충전 시작/종료 시각으로 복원)
    CREATE TABLE IF NOT EXISTS sessions (
      stat_id TEXT, chger_id TEXT, start TEXT, end TEXT, PRIMARY KEY (stat_id, chger_id, start)
    );
    CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);
  `);
  return _db;
}

export function readJson(rel, fallback) {
  const p = path.join(ROOT, rel);
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : fallback;
}

/** 격자: { source, placeholder, bbox:[minLat,minLng,maxLat,maxLng], cells:[{id,lat,lng,demand,near?:{[statId]:meters}}] } */
export function loadGrid() {
  return readJson('data/grid.json', { placeholder: true, cells: [], bbox: [37.48, 126.745, 37.525, 126.8] });
}

export function haversine(aLat, aLng, bLat, bLng) {
  const R = 6371000, r = Math.PI / 180;
  const dLat = (bLat - aLat) * r, dLng = (bLng - aLng) * r;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}
export const walkEstimate = (aLat, aLng, bLat, bLng) => haversine(aLat, aLng, bLat, bLng) * DETOUR;

/** 적격 충전소 단위 현재 상태 집계 */
export function currentStations(db = openDb()) {
  return db.prepare(`
    SELECT stat_id, MAX(stat_nm) AS name, MAX(addr) AS addr, AVG(lat) AS lat, AVG(lng) AS lng,
           MAX(use_time) AS use_time, MAX(stat_upd_dt) AS stat_upd_dt,
           COUNT(*) AS total,
           SUM(stat = '2') AS avail, SUM(stat = '3') AS charging,
           SUM(stat NOT IN ('2','3')) AS offline,
           SUM(stat NOT IN ('2','3') AND off_since IS NOT NULL AND off_since < ?) AS ghost
    FROM chargers WHERE eligible = 1 GROUP BY stat_id`).all(Date.now() - GHOST_HOURS * 3600000);
}

export function inBbox(s, bbox, marginDeg = 0.01) {
  const [a, b, c, d] = bbox;
  return s.lat >= a - marginDeg && s.lat <= c + marginDeg && s.lng >= b - marginDeg && s.lng <= d + marginDeg;
}

/**
 * 격자별 사각지대 판정 (세 단계).
 * static:  지도에 등록된 적격 충전소가 S 이내에 있으면 커버 (논문 기준, 고장 여부 무시)
 * working: 고장·통신이상·점검이 아닌 충전기가 있는 충전소가 S 이내에 있으면 커버
 * live:    지금 '충전대기'(빈) 충전기가 있는 충전소가 S 이내에 있으면 커버
 */
export function computeBlind(grid, stations, S = WALK_LIMIT_M) {
  const byId = new Map(stations.map((s) => [s.stat_id, s]));
  let dTot = 0, dStatic = 0, dWork = 0, dLive = 0;
  const cells = grid.cells.map((c) => {
    let nearStatic = Infinity, nearWork = Infinity, nearLive = Infinity;
    const cand = c.near
      ? Object.entries(c.near).map(([id, m]) => [byId.get(id), m]).filter(([s]) => s)
      : stations.map((s) => [s, walkEstimate(c.lat, c.lng, s.lat, s.lng)]);
    for (const [s, m] of cand) {
      if (s.total > 0 && m < nearStatic) nearStatic = m;
      if (s.total - s.offline > 0 && m < nearWork) nearWork = m;
      if (s.avail > 0 && m < nearLive) nearLive = m;
    }
    const blindStatic = nearStatic > S, blindWork = nearWork > S, blindLive = nearLive > S;
    dTot += c.demand;
    if (blindStatic) dStatic += c.demand;
    if (blindWork) dWork += c.demand;
    if (blindLive) dLive += c.demand;
    return { id: c.id, lat: c.lat, lng: c.lng, demand: c.demand, households: c.households ?? 0, blindStatic, blindWork, blindLive,
      nearStatic: Math.round(nearStatic), nearLive: Math.round(nearLive) };
  });
  return { blindStatic: dTot ? dStatic / dTot : 0, blindWorking: dTot ? dWork / dTot : 0, blindLive: dTot ? dLive / dTot : 0, demand: dTot, cells };
}
