import { NextRequest, NextResponse } from 'next/server';
// 주소 검색: 네이버 클라우드 Maps Geocoding (NAVER_MAP_ID/NAVER_MAP_SECRET) 또는 카카오 로컬 (KAKAO_REST_KEY)
export const dynamic = 'force-dynamic';
type R = { name: string; lat: number; lng: number };

async function naver(q: string, id: string, secret: string): Promise<R[]> {
  for (const host of ['https://maps.apigw.ntruss.com', 'https://naveropenapi.apigw.ntruss.com']) {
    const r = await fetch(`${host}/map-geocode/v2/geocode?query=${encodeURIComponent(q)}&coordinate=126.78,37.50`,
      { headers: { 'x-ncp-apigw-api-key-id': id, 'x-ncp-apigw-api-key': secret, Accept: 'application/json' } });
    if (!r.ok) continue;
    const j = await r.json();
    return (j.addresses || []).map((a: any) => ({ name: a.roadAddress || a.jibunAddress, lat: Number(a.y), lng: Number(a.x) }));
  }
  return [];
}

async function kakao(q: string, key: string): Promise<R[]> {
  for (const kind of ['address', 'keyword']) {
    const r = await fetch(`https://dapi.kakao.com/v2/local/search/${kind}.json?query=${encodeURIComponent(q)}&size=5`,
      { headers: { Authorization: `KakaoAK ${key}` } });
    const docs = r.ok ? (await r.json()).documents : [];
    if (docs?.length) return docs.map((d: any) => ({ name: d.place_name || d.address_name, lat: Number(d.y), lng: Number(d.x) }));
  }
  return [];
}

export async function GET(req: NextRequest) {
  const raw = (req.nextUrl.searchParams.get('q') || '').slice(0, 100).trim();
  const { NAVER_MAP_ID: id, NAVER_MAP_SECRET: secret, KAKAO_REST_KEY: kk } = process.env;
  if (!(id && secret) && !kk) return NextResponse.json({ error: 'disabled' }, { status: 501 });
  if (!raw) return NextResponse.json({ results: [] });
  const q = /부천/.test(raw) ? raw : `경기도 부천시 ${raw}`;
  const results = id && secret ? await naver(q, id, secret) : await kakao(q, kk!);
  return NextResponse.json({ results });
}
