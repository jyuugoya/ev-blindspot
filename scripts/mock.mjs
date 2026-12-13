// 개발용 가짜 데이터 (API 키 없이 화면 확인용). DB_PATH=data/mock.db 로만 실행됨.
// 실제 서비스/발표에는 절대 쓰지 말 것.
process.env.DB_PATH = 'data/mock.db';
const { openDb, loadGrid, computeBlind, inBbox } = await import('../lib/core.mjs');
import fs from 'node:fs';
fs.rmSync('data/mock.db', { force: true });
const db = openDb();
const grid = loadGrid();
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const ins = db.prepare(`INSERT INTO chargers VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,NULL,NULL,NULL,NULL)`);
// 충전소 위치·기수는 논문 자료(실제), 상태만 가상
const real = JSON.parse(fs.readFileSync('data/stations_paper.json', 'utf8'));
const stations = [];
for (const r of real) {
  const n = Math.min(r.n_slow, 8);
  stations.push({ id: r.id, lat: r.lat, lng: r.lng, n, busy: 0.3 + rnd() * 0.6, ghost: rnd() < 0.08 ? 1 + Math.floor(rnd() * n) : 0 });
  for (let k = 1; k <= n; k++)
    ins.run(r.id, String(k).padStart(2, '0'), r.name, r.addr, r.lat, r.lng, '02', '7', 'N', '', 'B0', '',
      '41190', '24시간 이용가능', '2', '', 1, Date.now());
}
// 7일치 10분 간격 스냅샷: 저녁~밤에 붐비는 패턴
const now = Math.floor(Date.now() / 600000) * 600000;
const snap = db.prepare(`INSERT INTO snap VALUES (?,?,?,?,?,?)`);
const met = db.prepare(`INSERT INTO metric VALUES (?,?,?,?,?,?,?,?,?)`);
db.exec('BEGIN');
for (let ts = now - 3 * 86400000; ts <= now; ts += 600000) {
  const h = new Date(ts + 9 * 3600000).getUTCHours();
  const curve = 0.25 + 0.6 * Math.max(0, Math.cos(((h - 22) / 24) * 2 * Math.PI));
  const cur = stations.map((s) => {
    let charging = 0, offline = 0;
    for (let k = 0; k < s.n; k++) { const r = rnd(); if (k < s.ghost || r < 0.03) offline++; else if (r < curve * s.busy * 1.4) charging++; }
    return { stat_id: s.id, lat: s.lat, lng: s.lng, total: s.n, charging, offline, avail: s.n - charging - offline };
  });
  for (const s of cur) snap.run(ts, s.stat_id, s.total, s.avail, s.charging, s.offline);
  const bl = computeBlind(grid, cur.filter((s) => inBbox(s, grid.bbox)));
  const sum = (k) => cur.reduce((x, s) => x + s[k], 0);
  met.run(ts, bl.blindStatic, bl.blindLive, cur.length, sum('total'), sum('avail'), sum('charging'), sum('offline'), bl.blindWorking);
  if (ts === now) {
    const up = db.prepare(`UPDATE chargers SET stat=? WHERE stat_id=? AND chger_id=?`);
    for (const s of cur) { let k = 1;
      for (let x = 0; x < s.charging; x++) up.run('3', s.stat_id, String(k++).padStart(2, '0'));
      for (let x = 0; x < s.offline; x++) up.run('5', s.stat_id, String(k++).padStart(2, '0'));
      const st = stations.find((z) => z.id === s.stat_id);
      for (let g = 1; g <= st.ghost; g++) db.prepare(`UPDATE chargers SET stat='1', off_since=? WHERE stat_id=? AND chger_id=?`)
        .run(now - (2 + rnd() * 20) * 86400000, s.stat_id, String(st.n - g + 1).padStart(2, '0')); }
  }
}
// 가상 충전 세션
const ses = db.prepare(`INSERT OR IGNORE INTO sessions VALUES (?,?,?,?)`);
const fmt = (t) => new Date(t + 9 * 3600000).toISOString().replace(/[-:T]/g, '').slice(0, 14);
for (const s of stations) for (let k = 1 + s.ghost; k <= s.n; k++) {
  let t = now - 3 * 86400000;
  while (t < now) { t += (2 + rnd() * 10 / s.busy) * 3600000; const dur = (1 + rnd() * 7) * 3600000; if (t + dur < now) ses.run(s.id, String(k).padStart(2, '0'), fmt(t), fmt(t + dur)); t += dur; }
}
db.exec('COMMIT');
db.prepare(`INSERT OR REPLACE INTO meta VALUES ('mock','1')`).run();
console.log('mock.db 생성 완료');
