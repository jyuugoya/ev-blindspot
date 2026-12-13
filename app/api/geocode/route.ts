import { NextRequest, NextResponse } from 'next/server';
// 주소 검색 (카카오 로컬 API). KAKAO_REST_KEY 가 없으면 비활성.
export const dynamic = 'force-dynamic';
export async function GET(req: NextRequest) {
  const key = process.env.KAKAO_REST_KEY;
  const q = (req.nextUrl.searchParams.get('q') || '').slice(0, 100);
  if (!key) return NextResponse.json({ error: 'disabled' }, { status: 501 });
  if (!q) return NextResponse.json({ results: [] });
  const url = `https://dapi.kakao.com/v2/local/search/address.json?query=${encodeURIComponent('부천 ' + q)}&size=5`;
  const r = await fetch(url, { headers: { Authorization: `KakaoAK ${key}` } });
  let docs = r.ok ? (await r.json()).documents : [];
  if (!docs?.length) {
    const r2 = await fetch(`https://dapi.kakao.com/v2/local/search/keyword.json?query=${encodeURIComponent('부천 ' + q)}&size=5`,
      { headers: { Authorization: `KakaoAK ${key}` } });
    docs = r2.ok ? (await r2.json()).documents : [];
  }
  return NextResponse.json({ results: (docs || []).map((d: any) => ({
    name: d.place_name || d.address_name, lat: Number(d.y), lng: Number(d.x) })) });
}
