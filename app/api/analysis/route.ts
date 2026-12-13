import { NextResponse } from 'next/server';
import { analysis, meta } from '@/lib/data';
export const dynamic = 'force-dynamic';
export async function GET() { return NextResponse.json({ ...analysis(), meta: meta() }); }
