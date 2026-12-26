import { NextResponse } from 'next/server';
import { getSessionUser } from '@/app/lib/server/auth';
import { query } from '@/app/lib/server/db';
import { dbErrorResponse, jsonError } from '@/app/lib/server/errors';

export async function PUT(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return jsonError(401, 'unauthorized', 'Chưa đăng nhập.');

    const body = await request.json().catch(() => null);
    const v = typeof body?.v === 'string' && body.v.trim() ? body.v.trim().slice(0, 32) : null;
    const at = typeof body?.at === 'string' && body.at.trim() ? body.at.trim().slice(0, 40) : new Date().toISOString();
    if (!v) return jsonError(400, 'invalid_consent', 'Phiên bản chính sách không hợp lệ.');

    await query(
      'UPDATE users SET consent_v = $1, consent_at = $2 WHERE id = $3',
      [v, at, user.id],
    );
    return NextResponse.json({ v, at });
  } catch (err) {
    return dbErrorResponse(err);
  }
}

export async function DELETE() {
  try {
    const user = await getSessionUser();
    if (!user) return jsonError(401, 'unauthorized', 'Chưa đăng nhập.');

    await query('UPDATE users SET consent_v = NULL, consent_at = NULL WHERE id = $1', [user.id]);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return dbErrorResponse(err);
  }
}
