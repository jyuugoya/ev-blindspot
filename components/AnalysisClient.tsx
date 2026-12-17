'use client';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import { BlindLine, HourBars } from './Charts';
import { CELL_COLORS, CELL_LABELS } from './AnalysisMap';

const AnalysisMap = dynamic(() => import('./AnalysisMap'), { ssr: false, loading: () => <div className="map" /> });
const pct = (v: number | null | undefined, d = 1) => (v == null ? '-' : `${(v * 100).toFixed(d)}%`);
const PAPER = { blind: 0.266, coverage: 0.759, coverage2: 0.84 }; // 논문: 노후저층 세대 배제율, 자가충전 불가 수요 커버율 CR(0), 2개소 전환 후

export default function AnalysisClient({ data }: { data: any }) {
  const [show, setShow] = useState([false, true, true, true]);
  const { now, meta, hourly, series, ghosts, turnover, candidates } = data;
  const days = meta.first ? ((meta.last - meta.first) / 86400000).toFixed(1) : '0';
  const nowH = Number(new Date().toLocaleString('en-US', { timeZone: 'Asia/Seoul', hour: 'numeric', hour12: false })) % 24;
  const peak = hourly.reduce((a: any, b: any) => ((b.blindLive ?? -1) > (a.blindLive ?? -1) ? b : a), hourly[0]);

  return (
    <>
      {meta.mock && <div className="banner">⚠ 개발용 가상 데이터예요. 실제 수치가 아니에요.</div>}
      {meta.gridPlaceholder && <div className="banner">ℹ 수요 격자가 임시(원미구 범위 균등 격자)예요. 논문의 자가충전 불가 수요 격자로 바꾸면 논문 수치와 직접 비교돼요.</div>}

      <section className="hero">
        <span className="eyebrow">선행 연구 × 실시간 IoT 데이터</span>
        <h2>충전소는 있는데, 왜 못 쓸까?</h2>
        <p>타 교과 논문에서는 등록된 공용 완속충전소 목록으로 충전 사각지대를 계산했습니다.
          여기서는 환경부 실시간 상태를 {days}일째 10분마다 수집해, 고장과 사용 중까지 반영했을 때
          원미구 노후 저층주거의 자가충전 불가 {now.hh.toLocaleString()}세대 중 걸어서 {meta.walkLimit}m(보행망 기준) 안에
          실제로 쓸 수 있는 충전기가 없는 세대가 얼마나 되는지 봅니다.</p>
      </section>

      <div className="tiles">
        <div className="card tile"><div className="label"><i className="sw" style={{ background: CELL_COLORS[3] }} />① 등록 기준 사각지대 (선행 연구)</div>
          <div className="value">{pct(now.blindStatic)}</div><div className="sub">{now.hhStatic.toLocaleString()}세대 · 선행 연구 {pct(1 - PAPER.coverage)}</div></div>
        <div className="card tile"><div className="label"><i className="sw" style={{ background: CELL_COLORS[2] }} />② 고장·통신이상 반영</div>
          <div className="value">{pct(now.blindWorking)}</div><div className="sub">{now.hhWorking.toLocaleString()}세대 · +{((now.blindWorking - now.blindStatic) * 100).toFixed(1)}%p · 유령 {now.ghost}기</div></div>
        <div className="card tile"><div className="label"><i className="sw" style={{ background: CELL_COLORS[1] }} />③ 지금 빈 충전기 기준</div>
          <div className="value">{pct(now.blindLive)}</div><div className="sub">{now.hhLive.toLocaleString()}세대 · +{((now.blindLive - now.blindStatic) * 100).toFixed(1)}%p · 빈 {now.avail}/{now.chargers}기</div></div>
        <div className="card tile dark"><div className="label">가장 나쁜 시간대 (평균)</div>
          <div className="value">{peak?.blindLive != null ? `${peak.hour}시` : '-'}</div><div className="sub">평균 {pct(peak?.blindLive)} 사각지대</div></div>
      </div>

      <div className="grid2">
        <div>
          <div className="mapwrap"><AnalysisMap cells={data.cells} cellM={data.cellM} stations={data.stations} ghosts={ghosts} candidates={candidates} show={show} /></div>
          <div className="legend">
            {[1, 2, 3].map((i) => (
              <label key={i} className={`chip ${show[i] ? 'on' : ''}`}>
                <input type="checkbox" checked={show[i]} onChange={() => setShow(show.map((v, j) => (j === i ? !v : v)))} />
                <i style={{ background: CELL_COLORS[i] }} />{CELL_LABELS[i]}
              </label>
            ))}
            <span className="chip plain"><i className="ring" />24시간 넘게 고장인 충전기</span><span className="chip plain"><i style={{ background: '#6a4ce2', borderRadius: '50%' }} />선행 연구 후보 공영주차장</span>
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card">
            <h2>시간대별 사각지대 (빈 충전기 기준)</h2>
            <p className="small muted" style={{ margin: '0 0 8px' }}>수요 중 걸어서 갈 수 있는 빈 충전기가 없는 비율, 시간대 평균</p>
            <HourBars values={hourly.map((h: any) => h.blindLive)} label="사각지대" highlight={nowH} color="var(--live)" />
          </div>
          <div className="card">
            <h2>시간대별 충전기 사용률</h2>
            <p className="small muted" style={{ margin: '0 0 8px' }}>쓸 수 있는 충전기 중 충전 중인 비율</p>
            <HourBars values={hourly.map((h: any) => h.occupancy)} label="사용률" highlight={nowH} height={140} color="var(--brand)" />
          </div>
        </div>
      </div>

      <section className="card" style={{ marginTop: 16 }}>
        <h2>시간에 따라 바뀌는 사각지대</h2>
        <p className="small muted" style={{ margin: '0 0 8px' }}>선행 연구는 하나의 숫자였지만, 실제 쓸 수 있는지까지 보면 시간마다 달라집니다.</p>
        <BlindLine series={series} />
      </section>

      <div className="grid2" style={{ marginTop: 16 }}>
        <section className="card">
          <h2>장기 고장 충전기 ({ghosts.length}기)</h2>
          <p className="small muted" style={{ margin: '0 0 8px' }}>지도·앱에는 등록돼 있지만 24시간 넘게 고장·통신이상·점검 상태인 공용 완속충전기 (일명 '유령 충전기')</p>
          <div style={{ maxHeight: 320, overflow: 'auto' }}>
            <table className="data">
              <thead><tr><th>충전소</th><th>상태</th><th>지속</th></tr></thead>
              <tbody>{ghosts.slice(0, 100).map((g: any) => (
                <tr key={g.id}><td>{g.name}<div className="small muted">{g.addr}</div></td><td>⚠ {g.state}</td><td>{g.days}일째</td></tr>
              ))}</tbody>
            </table>
          </div>
        </section>
        <section className="card">
          <h2>충전기 회전율 (선행 연구 한계 보완)</h2>
          <p className="small muted" style={{ margin: '0 0 8px' }}>수집 기간 중 끝난 충전 기록(시작·종료 시각)으로 계산</p>
          {turnover ? (
            <table className="data"><tbody>
              <tr><td>분석 범위 전체</td><td>충전기 1기당 하루 <b>{turnover.perChargerDay.toFixed(2)}회</b>, 1회 평균 {turnover.avgHours.toFixed(1)}시간, 시간 이용률 {pct(turnover.utilization)}</td></tr>
              {candidates.map((c: any) => (
                <tr key={c.name}><td>{c.name} 인근<div className="small muted">{c.dong} · {c.slots}면 · {c.note}</div></td>
                  <td>{c.nearby ? <>가장 가까운 충전소 3곳 ({c.nearby.chargers}기, 최근접 약 {c.nearby.nearestM}m), 지금 빈 {c.nearby.availNow}기
                    {c.turnover && <><br />1기당 하루 {c.turnover.perChargerDay.toFixed(2)}회 · 이용률 {pct(c.turnover.utilization)}</>}</> : <span className="muted">좌표 입력 필요</span>}</td></tr>
              ))}
            </tbody></table>
          ) : <p className="small muted">데이터가 쌓이는 중이에요.</p>}
          <p className="small muted">선행 연구: 자가충전 불가 수요 커버율 {pct(PAPER.coverage)} → 두 주차장 전환 시 {pct(PAPER.coverage2)}. 선정지 주변 충전기가 이미 붐빈다면 전환 효과가 더 클 수 있어요.</p>
        </section>
      </div>
      <p className="small muted" style={{ textAlign: 'center' }}>자료: 한국환경공단 전기자동차 충전소 정보(실시간), 선행 연구(타 교과 논문, 2026) 원미구 충전 사각지대 분석 자료.
        사각지대 거리는 OSM 보행망 최단거리(선행 연구와 동일), 내 주변 찾기는 직선거리×1.3 추정. 수집 {meta.snapshots}회.</p>
    </>
  );
}
