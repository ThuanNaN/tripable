import { NextResponse } from 'next/server';
import { query } from '@/app/lib/server/db';
import { createSession, setSessionCookie, verifyPassword } from '@/app/lib/server/auth';
import { normalizeEmail } from '@/app/lib/server/validation';
import { dbErrorResponse, jsonError } from '@/app/lib/server/errors';

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const email = normalizeEmail(body?.email);
    const password = typeof body?.password === 'string' ? body.password : '';
    if (!email || !password) {
      return jsonError(400, 'invalid_credentials', 'Vui lòng nhập đầy đủ email và mật khẩu.');
    }

    const res = await query<{ id: string; email: string; name: string; password_hash: string }>(
      'SELECT id, email, name, password_hash FROM users WHERE email = $1',
      [email],
    );
    const user = res.rows[0];
    if (!user || !(await verifyPassword(password, user.password_hash))) {
      return jsonError(401, 'invalid_credentials', 'Email hoặc mật khẩu chưa đúng.');
    }

    const { token, expiresAt } = await createSession(user.id);
    await setSessionCookie(token, expiresAt);

    return NextResponse.json({
      user: { id: user.id, email: user.email, name: user.name, avatar: '' },
    });
  } catch (err) {
    return dbErrorResponse(err);
  }
}
