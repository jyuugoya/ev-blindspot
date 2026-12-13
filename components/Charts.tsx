'use client';
import { useState } from 'react';

const pct = (v: number | null) => (v == null ? '데이터 없음' : `${Math.round(v * 100)}%`);

/** 0~23시 막대 (한 계열). 막대 끝 4px 라운드, 막대 사이 2px 간격, 호버 툴팁 */
export function HourBars({ values, label, height = 160, highlight, color = 'var(--series-1)' }:
  { values: (number | null)[]; label: string; height?: number; highlight?: number; color?: string }) {
  const [hov, setHov] = useState<number | null>(null);
  const W = 600, H = height, padL = 34, padB = 20, padT = 8;
  const max = Math.max(0.1, ...values.map((v) => v ?? 0));
  const top = Math.ceil(max * 10) / 10;
  const bw = (W - padL) / 24;
  const y = (v: number) => padT + (H - padB - padT) * (1 - v / top);
  return (
    <div style={{ position: 'relative' }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={label} onMouseLeave={() => setHov(null)}>
        {[0, top / 2, top].map((t) => (
          <g key={t}>
            <line x1={padL} x2={W} y1={y(t)} y2={y(t)} stroke={t === 0 ? 'var(--axis)' : 'var(--grid)'} strokeWidth={1} />
            <text x={padL - 6} y={y(t) + 4} fontSize={11} textAnchor="end" fill="var(--text-secondary)">{Math.round(t * 100)}%</text>
          </g>
        ))}
        {values.map((v, h) => {
          const x = padL + h * bw + 1, w = bw - 2;
          const hgt = v == null ? 0 : Math.max(0, y(0) - y(v));
          const r = Math.min(4, hgt);
          return (
            <g key={h} onMouseEnter={() => setHov(h)}>
              <rect x={padL + h * bw} y={padT} width={bw} height={H - padB - padT} fill="transparent" />
              {v != null && hgt > 0 && (
                <path d={`M${x},${y(0)} V${y(v) + r} Q${x},${y(v)} ${x + r},${y(v)} H${x + w - r} Q${x + w},${y(v)} ${x + w},${y(v) + r} V${y(0)} Z`}
                  fill={color} opacity={hov == null || hov === h ? 1 : 0.45}
                  stroke={highlight === h ? 'var(--text-primary)' : 'none'} strokeWidth={highlight === h ? 1.5 : 0} />
              )}
              {h % 3 === 0 && <text x={x + w / 2} y={H - 5} fontSize={11} textAnchor="middle" fill="var(--text-secondary)">{h}시</text>}
            </g>
          );
        })}
      </svg>
      {hov != null && (
        <div className="chart-tip" style={{ left: `${((padL + hov * bw + bw / 2) / W) * 100}%`, top: 0, transform: 'translate(-50%,-100%)' }}>
          <b>{hov}시</b> · {label} {pct(values[hov])}
        </div>
      )}
    </div>
  );
}

/** 24칸 미니 막대 (충전소 카드용) */
export function MiniHours({ values, nowHour }: { values: (number | null)[]; nowHour: number }) {
  const W = 120, H = 26, bw = W / 24;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width={120} height={26} aria-label="시간대별 평균 점유율">
      <line x1={0} x2={W} y1={H - 0.5} y2={H - 0.5} stroke="var(--axis)" />
      {values.map((v, h) => (
        <rect key={h} x={h * bw + 0.5} width={bw - 1} y={H - 1 - (v ?? 0) * (H - 3)} height={(v ?? 0) * (H - 3)}
          rx={1} fill={h === nowHour ? 'var(--series-2)' : 'var(--series-1)'}>
          <title>{h}시 평균 {v == null ? '데이터 없음' : `${Math.round(v * 100)}% 사용 중`}</title>
        </rect>
      ))}
    </svg>
  );
}

/** 시간 흐름 선 그래프: 지금 기준 배제율(선) + 논문 기준(점선). 크로스헤어 + 툴팁 */
type Pt = { ts: number; blindLive: number; blindStatic: number; blindWorking: number };
export function BlindLine({ series }: { series: Pt[] }) {
  const [hov, setHov] = useState<number | null>(null);
  if (series.length < 2) return <p className="muted small">아직 데이터가 쌓이는 중이에요 (10분마다 1개씩 추가).</p>;
  const W = 1150, H = 260, padL = 40, padR = 110, padT = 10, padB = 24;
  const t0 = series[0].ts, t1 = series[series.length - 1].ts;
  const max = Math.min(1, Math.ceil(Math.max(...series.map((s) => Math.max(s.blindLive, s.blindStatic, s.blindWorking))) * 10 + 0.5) / 10);
  const x = (t: number) => padL + ((t - t0) / (t1 - t0 || 1)) * (W - padL - padR);
  const y = (v: number) => padT + (H - padT - padB) * (1 - v / max);
  const path = (k: 'blindLive' | 'blindStatic' | 'blindWorking') => series.map((s, i) => `${i ? 'L' : 'M'}${x(s.ts).toFixed(1)},${y(s[k]).toFixed(1)}`).join('');
  const days: number[] = [];
  for (let d = Math.ceil((t0 + 9 * 3600000) / 86400000) * 86400000 - 9 * 3600000; d <= t1; d += 86400000) days.push(d);
  const last = series[series.length - 1];
  const fmt = (t: number) => new Date(t).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  const h = hov != null ? series[hov] : null;
  return (
    <div style={{ position: 'relative' }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="시간에 따른 충전 접근 배제율"
        onMouseMove={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const tx = t0 + (((e.clientX - r.left) / r.width) * W - padL) / (W - padL - padR) * (t1 - t0);
          let best = 0; for (let i = 0; i < series.length; i++) if (Math.abs(series[i].ts - tx) < Math.abs(series[best].ts - tx)) best = i;
          setHov(best);
        }} onMouseLeave={() => setHov(null)}>
        {[0, max / 2, max].map((t) => (
          <g key={t}>
            <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} stroke={t === 0 ? 'var(--axis)' : 'var(--grid)'} />
            <text x={padL - 6} y={y(t) + 4} fontSize={11} textAnchor="end" fill="var(--text-secondary)">{Math.round(t * 100)}%</text>
          </g>
        ))}
        {days.map((d) => (
          <g key={d}>
            <line x1={x(d)} x2={x(d)} y1={padT} y2={H - padB} stroke="var(--grid)" />
            <text x={x(d) + 3} y={H - 6} fontSize={11} fill="var(--text-secondary)">
              {new Date(d).toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric' })}</text>
          </g>
        ))}
        <path d={path('blindStatic')} fill="none" stroke="var(--text-secondary)" strokeWidth={2} strokeDasharray="5 4" />
        <path d={path('blindWorking')} fill="none" stroke="var(--series-2)" strokeWidth={2} />
        <path d={path('blindLive')} fill="none" stroke="var(--series-1)" strokeWidth={2} />
        {(() => {
          const labs = [
            { k: 'blindLive' as const, t: '빈 충전기 기준', c: 'var(--text-primary)' },
            { k: 'blindWorking' as const, t: '고장 제외', c: 'var(--text-primary)' },
            { k: 'blindStatic' as const, t: '등록 기준(선행 연구)', c: 'var(--text-secondary)' },
          ].map((l) => ({ ...l, y: y(last[l.k]) + 4 })).sort((a, b) => a.y - b.y);
          for (let i = 1; i < labs.length; i++) if (labs[i].y - labs[i - 1].y < 13) labs[i].y = labs[i - 1].y + 13;
          return labs.map((l) => <text key={l.k} x={W - padR + 6} y={l.y} fontSize={11} fill={l.c}>{l.t}</text>);
        })()}
        {h && (
          <g>
            <line x1={x(h.ts)} x2={x(h.ts)} y1={padT} y2={H - padB} stroke="var(--axis)" />
            <circle cx={x(h.ts)} cy={y(h.blindLive)} r={4} fill="var(--series-1)" stroke="var(--surface-1)" strokeWidth={2} />
          </g>
        )}
      </svg>
      {h && (
        <div className="chart-tip" style={{ left: `${(x(h.ts) / W) * 100}%`, top: 0, transform: 'translate(-50%,-100%)' }}>
          <b>{fmt(h.ts)}</b><br />빈 충전기 기준 {pct(h.blindLive)}<br />고장 제외 {pct(h.blindWorking)}<br />등록 기준(선행 연구) {pct(h.blindStatic)}
        </div>
      )}
    </div>
  );
}
