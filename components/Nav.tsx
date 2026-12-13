'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
export default function Nav() {
  const p = usePathname();
  return (
    <nav>
      <Link href="/" className={p === '/' ? 'on' : ''}>내 주변 빈 충전기</Link>
      <Link href="/analysis" className={p.startsWith('/analysis') ? 'on' : ''}>사각지대 분석</Link>
    </nav>
  );
}
