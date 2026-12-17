import { NextRequest, NextResponse } from 'next/server';
// 주소 검색: 네이버 클라우드 Maps Geocoding (NAVER_MAP_ID/NAVER_MAP_SECRET) → 카카오 로컬 (KAKAO_REST_KEY) → 키가 없으면 OSM Nominatim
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

async function osm(q: string): Promise<R[]> {
  // 부천·인천 서부 일대로 범위를 좁혀 검색 (Nominatim 이용 정책: 앱 이름을 User-Agent로 표시, 저빈도 사용)
  const u = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=kr&accept-language=ko`
    + `&viewbox=126.70,37.56,126.86,37.44&bounded=1&q=${encodeURIComponent(q)}`;
  const r = await fetch(u, { headers: { 'User-Agent': 'ev-blindspot/1.0 (university IoT class project)' } });
  if (!r.ok) return [];
  return ((await r.json()) as any[]).map((d) => ({ name: d.display_name, lat: Number(d.lat), lng: Number(d.lon) }));
}

export async function GET(req: NextRequest) {
  const raw = (req.nextUrl.searchParams.get('q') || '').slice(0, 100).trim();
  const { NAVER_MAP_ID: id, NAVER_MAP_SECRET: secret, KAKAO_REST_KEY: kk } = process.env;
  if (!raw) return NextResponse.json({ results: [] });
  const q = /부천/.test(raw) ? raw : `경기도 부천시 ${raw}`;
  let results: R[] = [];
  try {
    if (id && secret) results = await naver(q, id, secret);
    else if (kk) results = await kakao(q, kk);
    if (!results.length) results = await osm(raw);
  } catch { results = []; }
  return NextResponse.json({ results });
}
