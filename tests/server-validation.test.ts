import { describe, expect, it } from 'vitest';
import {
  isValidCheckinKey,
  isValidPassword,
  isValidPhotoId,
  normalizeEmail,
  pickCheckinFields,
} from '../app/lib/server/validation';
import { hashPassword, verifyPassword } from '../app/lib/server/auth';

describe('server validation', () => {
  it('normalizes valid emails and rejects invalid ones', () => {
    expect(normalizeEmail('  User@Example.COM ')).toBe('user@example.com');
    expect(normalizeEmail('not-an-email')).toBeNull();
    expect(normalizeEmail('')).toBeNull();
  });

  it('validates password length bounds', () => {
    expect(isValidPassword('1234567')).toBe(false);
    expect(isValidPassword('12345678')).toBe(true);
    expect(isValidPassword('a'.repeat(129))).toBe(false);
  });

  it('validates check-in keys and blocks _consent', () => {
    expect(isValidCheckinKey('ha-noi')).toBe(true);
    expect(isValidCheckinKey('d-001')).toBe(true);
    expect(isValidCheckinKey('_consent')).toBe(false);
    expect(isValidCheckinKey('../etc/passwd')).toBe(false);
  });

  it('strips lat/lon and clamps rating on check-in payload', () => {
    const out = pickCheckinFields({
      assetId: 'abc-123',
      checkedAt: '2026-12-26T00:00:00.000Z',
      gps: 'in',
      rating: 9,
      note: 'Đẹp',
      lat: 21.0285,
      lon: 105.8542,
    }) as Record<string, unknown>;
    expect(out.lat).toBeUndefined();
    expect(out.lon).toBeUndefined();
    expect(out.rating).toBe(5);
    expect(out.gps).toBe('in');
    expect(out.note).toBe('Đẹp');
  });

  it('validates photo ids', () => {
    expect(isValidPhotoId('550e8400-e29b-41d4-a716-446655440000')).toBe(true);
    expect(isValidPhotoId('../secret')).toBe(false);
  });
});

describe('password hashing', () => {
  it('hashes and verifies matching passwords only', async () => {
    const hash = await hashPassword('super-secret-123');
    expect(hash).not.toContain('super-secret-123');
    expect(await verifyPassword('super-secret-123', hash)).toBe(true);
    expect(await verifyPassword('wrong-password', hash)).toBe(false);
  });
});
