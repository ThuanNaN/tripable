import type { CheckInRecord } from '../types';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const KEY_RE = /^[a-z0-9_-]{1,64}$/;
const GPS_VALUES = new Set<CheckInRecord['gps']>(['in', 'out', 'none', 'skip']);

export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const email = raw.trim().toLowerCase();
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) return null;
  return email;
}

export function isValidPassword(raw: unknown): raw is string {
  return typeof raw === 'string' && raw.length >= 8 && raw.length <= 128;
}

export function normalizeName(raw: unknown, fallbackEmail: string): string {
  if (typeof raw === 'string') {
    const trimmed = raw.trim().slice(0, 80);
    if (trimmed) return trimmed;
  }
  return fallbackEmail.split('@')[0]?.slice(0, 80) || 'Người dùng';
}

export function isValidCheckinKey(key: string): boolean {
  return key !== '_consent' && KEY_RE.test(key);
}

/** Explicitly allowlist check-in fields so lat/lon can never be persisted even if a client sends them. */
export function pickCheckinFields(raw: unknown): Partial<CheckInRecord> {
  if (!raw || typeof raw !== 'object') return {};
  const obj = raw as Record<string, unknown>;
  const out: Partial<CheckInRecord> = {};

  if ('assetId' in obj) {
    out.assetId = typeof obj.assetId === 'string' && obj.assetId.length <= 128 ? obj.assetId : null;
  }
  if ('checkedAt' in obj && typeof obj.checkedAt === 'string' && obj.checkedAt.length <= 40) {
    out.checkedAt = obj.checkedAt;
  }
  if ('takenAt' in obj) {
    out.takenAt = typeof obj.takenAt === 'string' && obj.takenAt.length <= 40 ? obj.takenAt : null;
  }
  if ('gps' in obj && typeof obj.gps === 'string' && GPS_VALUES.has(obj.gps as CheckInRecord['gps'])) {
    out.gps = obj.gps as CheckInRecord['gps'];
  }
  if ('rating' in obj && typeof obj.rating === 'number' && Number.isFinite(obj.rating)) {
    out.rating = Math.min(5, Math.max(0, Math.round(obj.rating)));
  }
  if ('note' in obj && typeof obj.note === 'string') {
    out.note = obj.note.slice(0, 2000);
  }
  if ('prov' in obj) {
    out.prov = typeof obj.prov === 'string' && obj.prov.length <= 64 ? obj.prov : undefined;
  }
  if ('dname' in obj) {
    out.dname = typeof obj.dname === 'string' && obj.dname.length <= 120 ? obj.dname : undefined;
  }
  return out;
}

export function isValidPhotoId(id: string): boolean {
  return /^[a-f0-9-]{8,64}$/i.test(id);
}
