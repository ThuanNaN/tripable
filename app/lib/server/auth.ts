import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { cookies } from 'next/headers';
import { query } from './db';

const scryptAsync = promisify(scrypt);

export const SESSION_COOKIE = 'tripmap_session';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const KEY_LEN = 64;

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  avatar: string;
  consentV: string | null;
  consentAt: string | null;
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const derived = (await scryptAsync(password, salt, KEY_LEN)) as Buffer;
  return `${salt}:${derived.toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  const expected = Buffer.from(hexHash, 'hex');
  if (expected.length !== KEY_LEN) return false;
  const derived = (await scryptAsync(password, salt, KEY_LEN)) as Buffer;
  return timingSafeEqual(derived, expected);
}

export function shouldUseSecureCookie(): boolean {
  if (process.env.COOKIE_SECURE === 'true') return true;
  if (process.env.COOKIE_SECURE === 'false') return false;
  return process.env.NODE_ENV === 'production';
}

export async function createSession(userId: string): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(32).toString('hex');
  const idHash = hashToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await query(
    'INSERT INTO sessions (id_hash, user_id, expires_at) VALUES ($1, $2, $3)',
    [idHash, userId, expiresAt.toISOString()],
  );
  return { token, expiresAt };
}

export async function setSessionCookie(token: string, expiresAt: Date): Promise<void> {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: shouldUseSecureCookie(),
    path: '/',
    expires: expiresAt,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: shouldUseSecureCookie(),
    path: '/',
    maxAge: 0,
  });
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const idHash = hashToken(token);
  const res = await query<{
    id: string;
    email: string;
    name: string;
    consent_v: string | null;
    consent_at: Date | string | null;
  }>(
    `SELECT u.id, u.email, u.name, u.consent_v, u.consent_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.id_hash = $1 AND s.expires_at > NOW()`,
    [idHash],
  );
  const row = res.rows[0];
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    avatar: '',
    consentV: row.consent_v,
    consentAt: row.consent_at ? new Date(row.consent_at).toISOString() : null,
  };
}

export async function deleteCurrentSession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    await query('DELETE FROM sessions WHERE id_hash = $1', [hashToken(token)]);
  }
  await clearSessionCookie();
}
