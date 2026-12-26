import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { query } from '@/app/lib/server/db';
import { createSession, hashPassword, setSessionCookie } from '@/app/lib/server/auth';
import { isValidPassword, normalizeEmail, normalizeName } from '@/app/lib/server/validation';
import { dbErrorResponse, jsonError } from '@/app/lib/server/errors';

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const email = normalizeEmail(body?.email);
    if (!email) {
      return jsonError(400, 'invalid_email', 'Email không hợp lệ.');
    }
    if (!isValidPassword(body?.password)) {
      return jsonError(400, 'invalid_password', 'Mật khẩu cần từ 8 đến 128 ký tự.');
    }
    const name = normalizeName(body?.name, email);

    const existing = await query('SELECT 1 FROM users WHERE email = $1', [email]);
    if (existing.rowCount && existing.rowCount > 0) {
      return jsonError(409, 'email_exists', 'Email này đã được đăng ký.');
    }

    const id = randomUUID();
    const passwordHash = await hashPassword(body.password);
    await query(
      'INSERT INTO users (id, email, name, password_hash) VALUES ($1, $2, $3, $4)',
      [id, email, name, passwordHash],
    );

    const { token, expiresAt } = await createSession(id);
    await setSessionCookie(token, expiresAt);

    return NextResponse.json(
      { user: { id, email, name, avatar: '' } },
      { status: 201 },
    );
  } catch (err) {
    if ((err as { code?: string })?.code === '23505') {
      return jsonError(409, 'email_exists', 'Email này đã được đăng ký.');
    }
    return dbErrorResponse(err);
  }
}
