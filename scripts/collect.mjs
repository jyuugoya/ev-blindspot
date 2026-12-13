// 환경부(한국환경공단) 전기차 충전기 API 수집기. cron/systemd 타이머로 10분마다 실행.
//   node scripts/collect.mjs          → 상태 갱신 + 스냅샷 (충전기 목록이 6시간 넘게 지났으면 목록도 갱신)
//   node scripts/collect.mjs --info   → 충전기 목록(좌표·이용제한·종류) 전체 갱신만
import { openDb, isEligible, SLOW_TYPES, currentStations, loadGrid, computeBlind, inBbox, readJson } from '../lib/core.mjs';

const KEY = process.env.DATA_GO_KR_KEY; // 공공데이터포털 일반 인증키 (Decoding)
if (!KEY) { console.error('DATA_GO_KR_KEY 환경변수가 필요해요'); process.exit(1); }
const BASE = 'https://apis.data.go.kr/B552584/EvCharger';

// 논문과 같은 범위: 부천시 + 인접 시군구 (API 명세 zscode)
const ZSCODES = (process.env.ZSCODES || '41190,28237,28245,28200,11530,11470,11500,41390,41210').split(',');
const ZCODES = [...new Set(ZSCODES.map((z) => z.slice(0, 2)))];
const INFO_EVERY_MS = 6 * 3600 * 1000;

// 'YYYYMMDDHHmmss'(KST) → epoch ms
const kst = (t) => (t && /^\d{14}$/.test(t)
  ? Date.UTC(+t.slice(0, 4), +t.slice(4, 6) - 1, +t.slice(6, 8), +t.slice(8, 10), +t.slice(10, 12), +t.slice(12, 14)) - 9 * 3600000
  : null);
const OFF = new Set(['1', '4', '5', '9']);

// 상태 1건 반영: 고장 시작 시각(off_since) 유지 + 끝난 충전 세션 기록
function applyStatus(db, r) {
  const prev = db.prepare(`SELECT stat, off_since FROM chargers WHERE stat_id=? AND chger_id=?`).get(r.statId, r.chgerId);
  let offSince = null;
  if (OFF.has(r.stat)) offSince = prev && OFF.has(prev.stat) && prev.off_since ? prev.off_since : (kst(r.statUpdDt) ?? Date.now());
  db.prepare(`UPDATE chargers SET stat=?, stat_upd_dt=?, last_tsdt=?, last_tedt=?, now_tsdt=?, off_since=?
    WHERE stat_id=? AND chger_id=?`).run(r.stat, r.statUpdDt ?? '', r.lastTsdt ?? '', r.lastTedt ?? '', r.nowTsdt ?? '',
    offSince, r.statId, r.chgerId);
  if (r.lastTsdt && r.lastTedt && r.lastTedt > r.lastTsdt)
    db.prepare(`INSERT OR IGNORE INTO sessions VALUES (?,?,?,?)`).run(r.statId, r.chgerId, r.lastTsdt, r.lastTedt);
}

async function call(op, params) {
  const items = [];
  for (let page = 1; page < 50; page++) {
    const q = new URLSearchParams({ serviceKey: KEY, dataType: 'JSON', numOfRows: '9999', pageNo: String(page), ...params });
    const res = await fetch(`${BASE}/${op}?${q}`, { signal: AbortSignal.timeout(60000) });
    const text = await res.text();
    let j;
    try { j = JSON.parse(text); } catch { throw new Error(`${op} ${res.status}: ${text.slice(0, 200)}`); }
    if (j.resultCode && j.resultCode !== '00') throw new Error(`${op} ${j.resultCode} ${j.resultMsg}`);
    const it = j.items?.item ?? [];
    items.push(...(Array.isArray(it) ? it : [it]));
    if (items.length >= Number(j.totalCount || 0) || it.length === 0) break;
  }
  return items;
}

function syncInfo(db, rows, zscode) {
  const up = db.prepare(`INSERT INTO chargers (stat_id, chger_id, stat_nm, addr, lat, lng, chger_type, output, limit_yn,
      limit_detail, kind, kind_detail, zscode, use_time, stat, stat_upd_dt, eligible, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(stat_id, chger_id) DO UPDATE SET stat_nm=excluded.stat_nm, addr=excluded.addr, lat=excluded.lat,
      lng=excluded.lng, chger_type=excluded.chger_type, output=excluded.output, limit_yn=excluded.limit_yn,
      limit_detail=excluded.limit_detail, kind=excluded.kind, kind_detail=excluded.kind_detail, zscode=excluded.zscode,
      use_time=excluded.use_time, stat=excluded.stat, stat_upd_dt=excluded.stat_upd_dt, eligible=excluded.eligible,
      updated_at=excluded.updated_at`);
  const now = Date.now();
  const override = readJson('data/eligible_stations.json', null); // 논문의 적격 충전소 목록이 있으면 그걸 우선
  const overrideSet = override ? new Set(override) : null;
  db.exec('BEGIN');
  for (const r of rows) {
    const c = { limit_yn: r.limitYn, kind: r.kind, chger_type: r.chgerType };
    const eligible = overrideSet ? overrideSet.has(r.statId) && SLOW_TYPES.has(String(r.chgerType).padStart(2, '0')) : isEligible(c);
    up.run(r.statId, r.chgerId, r.statNm, r.addr, Number(r.lat), Number(r.lng), r.chgerType, String(r.output ?? ''),
      r.limitYn, r.limitDetail ?? '', r.kind, r.kindDetail ?? '', zscode, r.useTime ?? '', r.stat, r.statUpdDt ?? '',
      eligible ? 1 : 0, now);
    applyStatus(db, r);
  }
  db.exec('COMMIT');
}

async function main() {
  const db = openDb();
  const lastInfo = Number(db.prepare(`SELECT v FROM meta WHERE k='last_info'`).get()?.v || 0);
  const infoOnly = process.argv.includes('--info');

  if (infoOnly || Date.now() - lastInfo > INFO_EVERY_MS) {
    for (const z of ZSCODES) {
      const rows = await call('getChargerInfo', { zscode: z });
      syncInfo(db, rows, z);
      console.log(`[info] ${z}: ${rows.length}기`);
    }
    db.prepare(`INSERT OR REPLACE INTO meta VALUES ('last_info', ?)`).run(String(Date.now()));
  } else {
    // 최근 10분 사이 상태가 바뀐 충전기만 받아서 반영
    for (const zc of ZCODES) {
      const rows = await call('getChargerStatus', { zcode: zc, period: '10' });
      db.exec('BEGIN');
      for (const r of rows) applyStatus(db, r);
      db.exec('COMMIT');
      console.log(`[status] zcode ${zc}: ${rows.length}건 변경`);
    }
  }
  if (infoOnly) return;

  // 스냅샷: 분석 범위 안의 적격 충전소 상태 + 사각지대 지표
  const ts = Math.floor(Date.now() / 600000) * 600000; // 10분 단위로 정렬
  const grid = loadGrid();
  const stations = currentStations(db).filter((s) => inBbox(s, grid.bbox));
  const ins = db.prepare(`INSERT OR REPLACE INTO snap VALUES (?,?,?,?,?,?)`);
  db.exec('BEGIN');
  for (const s of stations) ins.run(ts, s.stat_id, s.total, s.avail, s.charging, s.offline);
  db.exec('COMMIT');
  const b = computeBlind(grid, stations);
  const sum = (k) => stations.reduce((a, s) => a + s[k], 0);
  db.prepare(`INSERT OR REPLACE INTO metric VALUES (?,?,?,?,?,?,?,?,?)`)
    .run(ts, b.blindStatic, b.blindLive, stations.length, sum('total'), sum('avail'), sum('charging'), sum('offline'), b.blindWorking);
  console.log(`[snap] ${new Date(ts).toISOString()} 충전소 ${stations.length}곳, 빈 충전기 ${sum('avail')}/${sum('total')}, ` +
    `배제율 등록기준 ${(b.blindStatic * 100).toFixed(1)}% / 고장제외 ${(b.blindWorking * 100).toFixed(1)}% / 지금 ${(b.blindLive * 100).toFixed(1)}%`);
}

main().catch((e) => { console.error(e); process.exit(1); });
