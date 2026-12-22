import { describe, it, expect, beforeEach, vi } from 'vitest';
import { makeStore, type Snapshot } from '../app/lib/store';
import type { CheckInRecord } from '../app/lib/types';

const REC: CheckInRecord = {
  assetId: 'ph_1',
  checkedAt: '2026-01-10T09:30:00.000Z',
  takenAt: '2026-01-10T09:30:00',
  gps: 'in',
  rating: 4,
  note: 'Đẹp',
};

beforeEach(() => {
  localStorage.clear();
});

describe('store db (localStorage-backed collection)', () => {
  it('set/get round-trips through localStorage', async () => {
    const store = makeStore();
    await store.db().doc('da-nang').set(REC);
    // A fresh store instance must see the same persisted record.
    await expect(makeStore().db().doc('da-nang').get()).resolves.toEqual(REC);
  });

  it('update merges into the existing record and delete removes it', async () => {
    const store = makeStore();
    await store.db().doc('ha-noi').set(REC);
    await store.db().doc('ha-noi').update({ rating: 5 });
    await expect(store.db().doc('ha-noi').get()).resolves.toEqual({ ...REC, rating: 5 });
    await store.db().doc('ha-noi').delete();
    await expect(store.db().doc('ha-noi').get()).resolves.toBeUndefined();
  });

  it('onSnapshot fires when a write goes through a different db() handle', async () => {
    const store = makeStore();
    const seen: Snapshot[] = [];
    store.db().onSnapshot((snap) => seen.push(snap));
    seen.length = 0; // ignore the initial snapshot
    await store.db().doc('hue').set(REC);
    expect(seen).toHaveLength(1);
    expect(seen[0].docs.map((d) => d.id)).toEqual(['hue']);
    expect(seen[0].metadata.fromCache).toBe(false);
  });

  it('unsubscribe stops further notifications', async () => {
    const store = makeStore();
    const seen: Snapshot[] = [];
    const off = store.db().onSnapshot((snap) => seen.push(snap));
    off();
    seen.length = 0;
    await store.db().doc('hue').set(REC);
    expect(seen).toHaveLength(0);
  });

  it('records persist exactly as written — no lat/lon is ever injected', async () => {
    const store = makeStore();
    await store.db().doc('da-nang').set(REC);
    const stored = JSON.parse(localStorage.getItem('tripable-checkins')!);
    expect(stored['da-nang']).toEqual(REC);
    expect(JSON.stringify(stored)).not.toContain('"lat"');
    expect(JSON.stringify(stored)).not.toContain('"lon"');
  });
});

describe('store assets', () => {
  it('upload/open round-trips the photo bytes', async () => {
    const store = makeStore();
    const blob = new Blob(['fake-jpeg-bytes'], { type: 'image/jpeg' });
    const { id } = await store.assets().upload(blob, { type: 'image/jpeg' });
    expect(id).toBeTruthy();
    const dataUrl = await store.assets().open(id);
    expect(dataUrl.startsWith('data:image/jpeg;base64,')).toBe(true);
    await store.assets().delete(id);
    await expect(store.assets().open(id)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('upload rejects an oversized blob', async () => {
    const store = makeStore();
    const big = new Blob([new Uint8Array(11 * 1024 * 1024)], { type: 'image/jpeg' });
    await expect(store.assets().upload(big)).rejects.toMatchObject({ code: 'too_large' });
  });

  it('storage quota failures propagate instead of silently dropping the write', async () => {
    const store = makeStore();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
      throw new DOMException('quota', 'QuotaExceededError');
    });
    await expect(store.db().doc('ha-noi').set(REC)).rejects.toThrow();
    await expect(store.db().doc('ha-noi').get()).resolves.toBeUndefined();
  });

  it('asset upload propagates a storage quota failure', async () => {
    const store = makeStore();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
      throw new DOMException('quota', 'QuotaExceededError');
    });
    await expect(store.assets().upload(new Blob(['bytes'], { type: 'image/jpeg' }))).rejects.toThrow();
  });
});

describe('store user + downloads', () => {
  it('user.me() returns the demo identity', async () => {
    await expect(makeStore().user()).resolves.toEqual({ id: 'demo', name: 'Khách', avatar: '' });
  });

  it('downloads.save() creates a download anchor', async () => {
    const store = makeStore();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    await store.downloads().save({ filename: 'tripmap.json', data: '{"ok":true}' });
    const anchor = document.querySelector('a[download="tripmap.json"]');
    expect(anchor).not.toBeNull();
    expect(anchor!.getAttribute('href')).toBe('blob:mock');
  });
});
