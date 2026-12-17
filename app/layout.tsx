import './globals.css';
import 'leaflet/dist/leaflet.css';
import type { Metadata } from 'next';
import Nav from '@/components/Nav';

export const metadata: Metadata = {
  title: '원미구 공용 완속충전 실시간 지도',
  description: '집에 충전기가 없는 저층주거지 전기차 이용자를 위한, 지금 걸어서 갈 수 있는 빈 공용 완속충전기 찾기',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Jua&family=Gowun+Dodum&display=swap" />
      </head>
      <body>
        <header className="top">
          <div className="inner">
            <a href="/" className="brand">
              <span className="logo" aria-hidden>
                <svg viewBox="0 0 24 24" width="18" height="18"><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z" fill="currentColor" /></svg>
              </span>
              <h1><span className="tFull">원미구 충전 가용성 모니터</span><span className="tShort">원미구 충전지도</span><small>공용 완속충전기 실시간 현황 · 부천시 원미구</small></h1>
            </a>
            <Nav />
          </div>
        </header>
        <main>{children}</main>
        <footer className="foot">
          실시간 자료: 한국환경공단 전기자동차 충전소 정보(공공데이터포털 Open API, 10분 간격 수집) · 지도 © OpenStreetMap<br />
          지능IoT 기말 프로젝트 · <a href="https://github.com/jyuugoya/ev-blindspot" target="_blank" rel="noreferrer">GitHub</a>
        </footer>
      </body>
    </html>
  );
}
