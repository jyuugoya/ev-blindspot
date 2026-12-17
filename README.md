# 부천시 원미구의 EV충전 실시간 모니터
### 원미구 노후 저층주거지 공용 완속충전기 실시간 가용성·사각지대 모니터

지능사물인터넷 기말 프로젝트. 논문 「원도심 노후 저층주거지의 전기차 충전 사각지대 해소를 위한 공영주차장 최적 입지 선정: 부천시 원미구를 중심으로」의
**한계 3(시간대별 이용 데이터 부재)** 을 환경부 실시간 충전기 상태 Open API로 보완한 서비스.

## 무엇을 보여주나
| 화면 | 내용 |
|---|---|
| **내 주변 빈 충전기** (`/`) | 아파트 전용·이용제한 충전기를 뺀 *진짜 공용 완속충전기*만, 도보 거리순, 지금 빈 자리 + 시간대별 평균 사용률 |
| **사각지대 분석** (`/analysis`) | ① 논문(등록) 기준 → ② 고장·통신이상 반영 → ③ 지금 빈 충전기 기준, 세 단계 사각지대 비율과 지도 |
| | 시간대별 사각지대·사용률, 시간에 따른 변화 그래프 |
| | 👻 유령 충전기: 지도엔 있지만 24시간 넘게 고장·통신이상인 충전기 |
| | 충전기 회전율: 충전 시작·종료 기록으로 1기당 하루 이용 횟수·이용률 (논문 선정 공영주차장 주변 포함) |

## 구조
```
환경부 충전기 API ──(10분마다, systemd timer)──▶ scripts/collect.mjs ──▶ SQLite(data/ev.db)
                                                                         │
                         브라우저 ◀── nginx(80) ◀── Next.js(3000) ◀──────┘
```
- `lib/core.mjs` 적격 충전기 판정(이용제한 N, 공동주택시설 아님, AC완속), 사각지대 계산 (수집기·웹 공용)
- `data/grid.json` 수요 격자 (논문 100m 격자로 교체 가능), `data/candidates.json` 공영주차장 후보지
- 보행거리: 격자에 `near`(보행망 거리)가 있으면 사용, 없으면 직선거리 × 1.3

## 로컬 실행
```bash
npm install
npm run mock                         # 가상 데이터(data/mock.db) — 화면 확인용
DB_PATH=data/mock.db npm run dev
DATA_GO_KR_KEY=... npm run collect   # 실제 수집
```

## 서버 배포 (네이버 클라우드/AWS, Ubuntu)
```bash
curl -fsSL https://raw.githubusercontent.com/jyuugoya/ev-blindspot/main/deploy/setup.sh -o setup.sh
bash setup.sh <공공데이터포털 인증키(Decoding)>
```
코드 수정 후: `bash ~/app/deploy/update.sh` · 수집 로그: `journalctl -u ev-collect -f`

## 데이터
- 한국환경공단 전기자동차 충전소 정보 (getChargerInfo, getChargerStatus) — 공공데이터포털
- 논문 분석 자료 (건축물대장, 연속지적도, OSM 보행망, 공영주차장 표준데이터)
