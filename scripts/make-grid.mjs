// 임시 격자 생성기: 논문 격자 파일(data/grid.json)이 없을 때만 사용.
// 원미구 대략 범위를 100m 격자로 나누고 수요를 1로 둔다 (실제 수요 아님 → placeholder: true).
import fs from 'node:fs';
const bbox = [37.48, 126.745, 37.525, 126.8];
const dLat = 100 / 111320, dLng = 100 / (111320 * Math.cos((37.5 * Math.PI) / 180));
const cells = [];
for (let lat = bbox[0] + dLat / 2, i = 0; lat < bbox[2]; lat += dLat, i++)
  for (let lng = bbox[1] + dLng / 2, j = 0; lng < bbox[3]; lng += dLng, j++)
    cells.push({ id: `${i}_${j}`, lat: +lat.toFixed(6), lng: +lng.toFixed(6), demand: 1 });
const out = { source: '임시 격자 (원미구 대략 범위, 수요 균등)', placeholder: true, bbox, cellM: 100, cells };
if (fs.existsSync('data/grid.json') && !process.argv.includes('--force')) {
  console.error('data/grid.json 이 이미 있어요. 덮어쓰려면 --force'); process.exit(1);
}
fs.writeFileSync('data/grid.json', JSON.stringify(out));
console.log(`임시 격자 ${cells.length}개 생성`);
