import { NextResponse } from 'next/server';
import { deleteCurrentSession } from '@/app/lib/server/auth';
import { dbErrorResponse } from '@/app/lib/server/errors';

export async function POST() {
  try {
    await deleteCurrentSession();
    return NextResponse.json({ ok: true });
  } catch (err) {
    return dbErrorResponse(err);
  }
}
