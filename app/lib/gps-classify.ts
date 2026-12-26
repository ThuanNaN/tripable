// GPS classification (judge() ported from tripable-raw). Reads lat/lon from EXIF only when the map is loaded,
// then classifies a photo as 'in'/'out'/'none'. The coordinates themselves are never stored — callers persist
// only the resulting gps label. See app/lib/exif.ts and app/lib/store.ts (privacy notes).

import { LON0, LAT0, KX, SC } from './constants';
import type { CheckInRecord, Province } from './types';

/** Project a lon/lat into the map's SVG coordinate space. */
export function toXY(lon: number, lat: number): [number, number] {
  return [(lon - LON0) * KX * SC, (LAT0 - lat) * SC];
}

function pointInPoly(x: number, y: number, poly: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
    const intersect = ((yi > y) !== (yj > y)) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** Convert a province path ("M x,y L x,y … Z") into an ordered polygon of map-space points. */
function polyFromPath(path: string): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const group of path.match(/-?\d+\.?\d*(?:\s*,\s*-?\d+\.?\d*)+/g) || []) {
    const nums = group.split(',').map(Number);
    for (let i = 0; i + 1 < nums.length; i += 2) out.push([nums[i], nums[i + 1]]);
  }
  return out;
}

/**
 * Classify a photo's GPS against the target unit. `provinces` is required for fill/stroke tests; pass null to
 * force 'none'. Mirrors the prototype: a point inside the target's own outline (or its containing province) is
 * 'in'; otherwise, if it lands in another province, 'out' names that province; else 'out' outside all.
 */
export function judgeGPS(
  it: { id: string; name?: string; parent?: string; path?: string },
  ex: { lat?: number; lon?: number } | null,
  provinces: Province[] | null,
): { status: CheckInRecord['gps']; text: string } {
  if (it.parent) return { status: 'skip', text: 'Điểm đặc biệt, không kiểm tra GPS.' };
  if (!ex || ex.lat == null || ex.lon == null) {
    return { status: 'none', text: 'Ảnh không có GPS. Ảnh gửi qua ứng dụng tin nhắn thường bị mất tọa độ.' };
  }
  const [x, y] = toXY(ex.lon, ex.lat);

  if (it.path) {
    const own = polyFromPath(it.path);
    if (own.length >= 3 && pointInPoly(x, y, own)) {
      return { status: 'in', text: 'Tọa độ trong ảnh nằm trong ' + it.name + '.' };
    }
  }

  if (provinces) {
    for (const p of provinces) {
      const poly = polyFromPath(p.path);
      if (poly.length >= 3 && pointInPoly(x, y, poly)) {
        if (p.id === it.id) return { status: 'in', text: 'Tọa độ trong ảnh nằm trong ' + it.name + '.' };
        return { status: 'out', text: `Tọa độ trong ảnh thuộc ${p.name}, không phải ${it.name}.` };
      }
    }
  }

  return { status: 'out', text: 'Tọa độ trong ảnh nằm ngoài ranh giới ' + it.name + '.' };
}
