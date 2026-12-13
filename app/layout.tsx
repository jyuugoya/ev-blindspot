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
      <body>
        <header className="top">
          <h1>⚡ 원미구 충전 사각지대 모니터</h1>
          <Nav />
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
