import { NextResponse, connection } from 'next/server';
import { query } from '@/app/lib/server/db';

export async function GET() {
  await connection();
  try {
    await query('SELECT 1');
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('[health] db check failed', err);
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}
