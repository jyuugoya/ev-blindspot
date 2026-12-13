import { NextRequest, NextResponse } from 'next/server';
import { nearby, meta } from '@/lib/data';
export const dynamic = 'force-dynamic';
export async function GET(req: NextRequest) {
  const lat = Number(req.nextUrl.searchParams.get('lat')), lng = Number(req.nextUrl.searchParams.get('lng'));
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat - 37.5) > 1 || Math.abs(lng - 126.78) > 1)
    return NextResponse.json({ error: '원미구 근처 좌표가 필요해요' }, { status: 400 });
  const saved = (req.nextUrl.searchParams.get('saved') || '').split(',').filter((x) => /^[A-Za-z0-9_-]{1,40}$/.test(x)).slice(0, 30);
  return NextResponse.json({ ...nearby(lat, lng, 15, saved), meta: meta() });
}
