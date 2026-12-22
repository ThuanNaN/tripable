import { describe, it, expect } from 'vitest';
import {
  effectiveRecords, writeKeyFor, counts, distByProv, badges, needConsent, canWrite, checkinPayload, hLevel,
  type MapState,
} from '../app/lib/map-data';
import { POLICY_V } from '../app/lib/constants';
import type { CheckInRecord, DistUnit, GeoData, Province } from '../app/lib/types';

const prov = (id: string, over: Partial<Province> = {}): Province => ({
  id, name: id, region: 'tdmnpb', city: 0, path: 'M0,0Z', cx: 0, cy: 0, bbox: [0, 0, 0, 0], ...over,
});

const rec = (over: Partial<CheckInRecord> = {}): CheckInRecord => ({
  assetId: null, checkedAt: '2026-01-10T09:30:00.000Z', takenAt: '2026-01-10T09:30:00',
  gps: 'in', rating: 4, note: '', ...over,
});

const geo63: GeoData = {
  viewBox: [-6, 22, 884, 1014],
  provinces: [prov('ha-noi', { city: 1 }), prov('da-nang', { city: 1, region: 'btb' })],
  islands: [{ id: 'hoang-sa', name: 'Hoàng Sa', parent: 'da-nang', path: 'M0,0Z', n: 12, bbox: [0, 0, 1, 1] }],
};

const geo34: GeoData = {
  viewBox: [-6, 22, 884, 1014],
  provinces: [
    prov('da-nang-quang-nam', { name: 'Đà Nẵng – Quảng Nam', region: 'btb', parts: ['da-nang', 'quang-nam'], partNames: ['Đà Nẵng', 'Quảng Nam'] }),
    prov('cao-bang', { parts: ['cao-bang'], partNames: ['Cao Bằng'] }),
  ],
  islands: geo63.islands,
};

const distUnits: DistUnit[] = [
  { id: 'd-001', name: 'Ba Đình', type: 'Quận', p: 'ha-noi', path: 'M0,0Z', cx: 0, cy: 0, bbox: [0, 0, 0, 0] as const, region: 'tdmnpb' as const },
  { id: 'd-002', name: 'Hoàn Kiếm', type: 'Quận', p: 'ha-noi', path: 'M0,0Z', cx: 0, cy: 0, bbox: [0, 0, 0, 0] as const, region: 'tdmnpb' as const },
];

const state = (over: Partial<MapState> = {}): MapState => ({
  map: '63', level: 'tinh', geo: geo63, demo: false, guest: false,
  demoData: {}, checkins: {}, consent: null, ...over,
});

describe('effectiveRecords — mode 63', () => {
  it('uses the province\'s own record', () => {
    const v = effectiveRecords(state({ checkins: { 'da-nang': rec() } }));
    expect(v['da-nang']?._key).toBe('da-nang');
    expect(v['da-nang']?._viaDist).toBeUndefined();
  });

  it('derives a province from its newest district check-in', () => {
    const v = effectiveRecords(state({
      checkins: {
        'd-001': rec({ prov: 'ha-noi', takenAt: '2025-06-01T00:00:00', checkedAt: '2025-06-01T00:00:00.000Z' }),
        'd-002': rec({ prov: 'ha-noi', takenAt: '2026-02-01T00:00:00', checkedAt: '2026-02-01T00:00:00.000Z' }),
      },
    }));
    expect(v['ha-noi']?._key).toBe('d-002');
    expect(v['ha-noi']?._viaDist).toBe(true);
  });

  it('falls back to checkedAt when takenAt is absent for newest-wins', () => {
    const v = effectiveRecords(state({
      checkins: {
        'd-001': rec({ prov: 'ha-noi', takenAt: null, checkedAt: '2026-03-01T00:00:00.000Z' }),
        'd-002': rec({ prov: 'ha-noi', takenAt: '2026-01-01T00:00:00', checkedAt: '2026-01-01T00:00:00.000Z' }),
      },
    }));
    expect(v['ha-noi']?._key).toBe('d-001');
  });

  it('own record beats district derivation', () => {
    const v = effectiveRecords(state({
      checkins: { 'ha-noi': rec(), 'd-001': rec({ prov: 'ha-noi', takenAt: '2027-01-01T00:00:00' }) },
    }));
    expect(v['ha-noi']?._key).toBe('ha-noi');
    expect(v['ha-noi']?._viaDist).toBeUndefined();
  });

  it('includes islands in both modes', () => {
    expect(effectiveRecords(state({ checkins: { 'hoang-sa': rec({ gps: 'skip' }) } }))['hoang-sa']?._key).toBe('hoang-sa');
    expect(effectiveRecords(state({ map: '34', geo: geo34, checkins: { 'hoang-sa': rec({ gps: 'skip' }) } }))['hoang-sa']).toBeTruthy();
  });

  it('demo/guest reads demoData, live reads checkins', () => {
    const s = state({ demo: true, demoData: { 'ha-noi': rec() }, checkins: { 'da-nang': rec() } });
    expect(Object.keys(effectiveRecords(s))).toEqual(['ha-noi']);
  });
});

describe('effectiveRecords — mode 34', () => {
  it('own n-<id> record wins over part records', () => {
    const v = effectiveRecords(state({ map: '34', geo: geo34, checkins: { 'n-da-nang-quang-nam': rec(), 'da-nang': rec() } }));
    expect(v['da-nang-quang-nam']?._key).toBe('n-da-nang-quang-nam');
  });

  it('derives from an old province inside the merge, marking _from on rename', () => {
    const v = effectiveRecords(state({ map: '34', geo: geo34, checkins: { 'quang-nam': rec() } }));
    expect(v['da-nang-quang-nam']?._from).toBe('Quảng Nam');
  });

  it('derived mode-34 records keep the SOURCE record key (edits/deletes hit the real doc)', () => {
    const v = effectiveRecords(state({ map: '34', geo: geo34, checkins: { 'quang-nam': rec() } }));
    expect(v['da-nang-quang-nam']?._key).toBe('quang-nam');
    const own = effectiveRecords(state({ map: '34', geo: geo34, checkins: { 'n-da-nang-quang-nam': rec() } }));
    expect(own['da-nang-quang-nam']?._key).toBe('n-da-nang-quang-nam');
  });

  it('picks the newest derivable part', () => {
    const v = effectiveRecords(state({
      map: '34', geo: geo34,
      checkins: {
        'da-nang': rec({ takenAt: '2025-01-01T00:00:00' }),
        'quang-nam': rec({ takenAt: '2026-01-01T00:00:00' }),
      },
    }));
    expect(v['da-nang-quang-nam']?._from).toBe('Quảng Nam');
  });

  it('single-part provinces still derive from the old slug, keyed by the source', () => {
    const v = effectiveRecords(state({ map: '34', geo: geo34, checkins: { 'cao-bang': rec() } }));
    expect(v['cao-bang']?._key).toBe('cao-bang');
  });
});

describe('district level', () => {
  it('hLevel is false when district data has not loaded', () => {
    expect(hLevel(state({ level: 'huyen' }))).toBe(false);
  });

  it('returns only district records at district level', () => {
    const v = effectiveRecords(state({ level: 'huyen', dist: { units: distUnits }, checkins: { 'd-001': rec() } }));
    expect(Object.keys(v)).toContain('d-001');
    expect(v['ha-noi']).toBeUndefined();
  });

  it('distByProv does not crash without dist and counts done/left with it', () => {
    expect(distByProv(state())).toEqual({});
    const bp = distByProv(state({ dist: { units: distUnits }, checkins: { 'd-001': rec() } }));
    expect(bp['ha-noi']).toMatchObject({ total: 2, done: 1 });
    expect(bp['ha-noi'].left.map((u) => u.id)).toEqual(['d-002']);
  });
});

describe('counts / badges / writeKeyFor / needConsent', () => {
  it('counts done units per region', () => {
    const c = counts(state({ checkins: { 'ha-noi': rec() } }));
    expect(c).toMatchObject({ n: 1, N: 2 });
    expect(c.per.tdmnpb).toEqual({ done: 1, total: 1 });
    expect(c.per.btb).toEqual({ done: 0, total: 1 });
  });

  it('badges unlock Khởi hành on the first check-in only', () => {
    const b = badges(state({ checkins: { 'ha-noi': rec() } }));
    expect(b.find((x) => x.name === 'Khởi hành')?.got).toBe(true);
    expect(b.find((x) => x.name === '10 tỉnh')?.got).toBe(false);
  });

  it('writeKeyFor keys districts/islands by id, 63 by id, 34 by part or n-<id>', () => {
    expect(writeKeyFor({ id: 'd-001', isDist: true }, '63')).toBe('d-001');
    expect(writeKeyFor({ id: 'hoang-sa', parent: 'da-nang' }, '34')).toBe('hoang-sa');
    expect(writeKeyFor({ id: 'cao-bang', parts: ['cao-bang'] }, '34')).toBe('cao-bang');
    expect(writeKeyFor({ id: 'da-nang-quang-nam', parts: ['da-nang', 'quang-nam'] }, '34')).toBe('n-da-nang-quang-nam');
  });

  it('needConsent gates on the current policy version', () => {
    expect(needConsent(state({ consent: null }))).toBe(true);
    expect(needConsent(state({ consent: { v: 'old', at: 'x' } }))).toBe(true);
    expect(needConsent(state({ consent: { v: POLICY_V, at: 'x' } }))).toBe(false);
  });

  it('canWrite is true only in live mode outside demo', () => {
    expect(canWrite({ mode: 'live', demo: false })).toBe(true);
    expect(canWrite({ mode: 'live', demo: true })).toBe(false);
    expect(canWrite({ mode: 'guest', demo: false })).toBe(false);
    expect(canWrite({ mode: 'demo', demo: false })).toBe(false);
    expect(canWrite({ mode: 'connecting', demo: false })).toBe(false);
  });
});

describe('checkinPayload (what submit() persists)', () => {
  const base = { assetId: 'ph_1', checkedAt: '2026-01-10T09:30:00.000Z', takenAt: '2026-01-10T09:30:00', gps: 'in' as const, rating: 4, note: 'Đẹp' };

  it('district payloads carry prov + dname so mode-63 derivation can fire', () => {
    const p = checkinPayload({ id: 'd-001', name: 'Ba Đình', isDist: true, p: 'ha-noi' }, base);
    expect(p).toMatchObject({ ...base, prov: 'ha-noi', dname: 'Ba Đình' });
  });

  it('province and island payloads carry no prov/dname', () => {
    expect(checkinPayload({ id: 'ha-noi', name: 'Hà Nội' }, base)).toEqual(base);
    expect(checkinPayload({ id: 'hoang-sa', name: 'Hoàng Sa', parent: 'da-nang' }, base)).toEqual(base);
  });

  it('never carries lat/lon', () => {
    const p = checkinPayload({ id: 'd-001', name: 'Ba Đình', isDist: true, p: 'ha-noi' }, base);
    expect(Object.keys(p).sort()).toEqual(['assetId', 'checkedAt', 'dname', 'gps', 'note', 'prov', 'rating', 'takenAt']);
  });
});
