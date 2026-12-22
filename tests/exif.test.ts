import { describe, it, expect } from 'vitest';
import { readExif, exifToLocal } from '../app/lib/exif';
import { judgeGPS, toXY } from '../app/lib/gps-classify';
import { LON0, LAT0, KX, SC } from '../app/lib/constants';
import type { Province } from '../app/lib/types';

/**
 * Build a minimal little-endian EXIF JPEG: FFD8 + APP1 with a DateTime tag
 * and a GPS IFD (lat 21°0′0″N, lon 105°52′0″E). Offsets are computed so the
 * parser's `t + g32(vo)` arithmetic lands on the real data.
 */
function syntheticExifJpeg(): ArrayBuffer {
  const dateStr = '2026:01:10 09:30:00\0';
  const dateBytes = new TextEncoder().encode(dateStr);
  const rat = (n: number, d: number) => new Uint32Array([n, d]);

  // TIFF layout (offsets relative to TIFF start):
  //   0: header (8 bytes) → IFD0 at 8
  //   IFD0: count(2) + 2 entries(24) + next(4) = 30 bytes → ends 38
  //   GPS IFD at 38: count(2) + 4 entries(48) + next(4) = 54 bytes → ends 92
  //   data area: date string at 92 (20 bytes), lat rationals at 112 (24), lon rationals at 136 (24)
  const IFD0 = 8, GPS_IFD = 38, DATE_OFF = 92, LAT_OFF = 112, LON_OFF = 136;
  const tiffSize = LON_OFF + 24;
  const buf = new ArrayBuffer(12 + tiffSize);
  const v = new DataView(buf);
  let p = 0;
  const u8 = (n: number) => { v.setUint8(p++, n); };
  const u16 = (n: number) => { v.setUint16(p, n, true); p += 2; };
  const u32 = (n: number) => { v.setUint32(p, n, true); p += 4; };
  const bytes = (arr: Uint8Array) => { arr.forEach((b) => u8(b)); };
  const ascii = (s: string) => { for (const c of s) u8(c.charCodeAt(0)); };

  u8(0xff); u8(0xd8); // SOI
  u8(0xff); u8(0xe1); // APP1
  const app1Len = buf.byteLength - p - 2;
  u16(app1Len + 2);
  ascii('Exif'); u8(0); u8(0);
  // TIFF header
  ascii('II'); u16(42); u32(IFD0);
  // IFD0: DateTime (0x0132) then GPS pointer (0x8825)
  u16(2);
  u16(0x0132); u16(2); u32(dateBytes.length); u32(DATE_OFF);
  u16(0x8825); u16(4); u32(1); u32(GPS_IFD);
  u32(0); // next IFD
  // GPS IFD
  u16(4);
  u16(1); u16(2); u32(2); ascii('N\0'); u16(0); // latRef inline (padded to 4 bytes)
  u16(2); u16(5); u32(3); u32(LAT_OFF); // latitude
  u16(3); u16(2); u32(2); ascii('E\0'); u16(0); // lonRef inline (padded to 4 bytes)
  u16(4); u16(5); u32(3); u32(LON_OFF); // longitude
  u32(0);
  // Data area
  bytes(dateBytes);
  bytes(new Uint8Array(rat(21, 1).buffer));
  bytes(new Uint8Array(rat(0, 1).buffer));
  bytes(new Uint8Array(rat(0, 1).buffer));
  bytes(new Uint8Array(rat(105, 1).buffer));
  bytes(new Uint8Array(rat(52, 1).buffer));
  bytes(new Uint8Array(rat(0, 1).buffer));
  return buf;
}

const square = (id: string, x0: number, y0: number): Province => ({
  id, name: id, region: 'tdmnpb', city: 0,
  path: `M${x0},${y0}L${x0 + 10},${y0}L${x0 + 10},${y0 + 10}L${x0},${y0 + 10}Z`,
  cx: x0, cy: y0, bbox: [x0, y0, x0 + 10, y0 + 10],
});

const lonLatFor = (x: number, y: number): { lat: number; lon: number } => ({
  lon: LON0 + x / (KX * SC),
  lat: LAT0 - y / SC,
});

describe('readExif', () => {
  it('parses DateTime and GPS from a synthetic EXIF JPEG', () => {
    const ex = readExif(syntheticExifJpeg());
    expect(ex.date).toBe('2026:01:10 09:30:00');
    expect(ex.lat).toBeCloseTo(21, 5);
    expect(ex.lon).toBeCloseTo(105 + 52 / 60, 5);
  });

  it('returns {} for non-JPEG and for JPEGs without EXIF', () => {
    expect(readExif(new ArrayBuffer(8))).toEqual({});
    expect(readExif(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]).buffer)).toEqual({});
  });
});

describe('exifToLocal', () => {
  it('converts EXIF DateTime to a local ISO string and rejects junk', () => {
    expect(exifToLocal('2026:01:10 09:30:00')).toBe('2026-01-10T09:30:00');
    expect(exifToLocal(undefined)).toBeNull();
    expect(exifToLocal('10/01/2026')).toBeNull();
  });
});

describe('judgeGPS — only a gps label ever leaves this function', () => {
  it('returns skip for special points and none without coordinates', () => {
    expect(judgeGPS({ id: 'hoang-sa', parent: 'da-nang' }, { lat: 16, lon: 109 }, null).status).toBe('skip');
    expect(judgeGPS({ id: 'ha-noi' }, null, null).status).toBe('none');
  });

  it('classifies a point inside the unit outline as in', () => {
    const unit = square('ha-noi', 0, 0);
    const res = judgeGPS({ id: 'ha-noi', name: 'Hà Nội', path: unit.path }, lonLatFor(5, 5), [unit]);
    expect(res).toMatchObject({ status: 'in' });
  });

  it('classifies a point inside another province as out, naming it', () => {
    const unit = square('ha-noi', 0, 0);
    const other = square('da-nang', 100, 100);
    const res = judgeGPS({ id: 'ha-noi', name: 'Hà Nội', path: unit.path }, lonLatFor(105, 105), [unit, other]);
    expect(res.status).toBe('out');
    expect(res.text).toContain('da-nang');
  });

  it('classifies a point outside every outline as out, and uses toXY projection', () => {
    const unit = square('ha-noi', 0, 0);
    expect(judgeGPS({ id: 'ha-noi', name: 'Hà Nội', path: unit.path }, lonLatFor(500, 500), [unit]).status).toBe('out');
    expect(toXY(LON0, LAT0)).toEqual([0, 0]);
  });
});
