import { NextResponse } from 'next/server';
import { query } from '@/app/lib/server/db';

export async function GET() {
  try {
    await query('SELECT 1');
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('[health] db check failed', err);
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}
