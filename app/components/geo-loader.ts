// Loads the map JSON geometry files (public/data/vn63.json, vn34.json, vn63d.json) that the prototype served
// from web/. These are large data-only assets; load them once per mode and cache in memory.

import type { DistData, DistUnit, GeoData } from '../lib/types';

const GEO_URL: Record<'63' | '34', string> = {
  '63': '/data/vn63.json',
  '34': '/data/vn34.json',
};

const cache: Partial<Record<'63' | '34', GeoData>> = {};
let distRaw: DistData | null = null;

export async function loadGeoJson(mode: '63' | '34'): Promise<GeoData> {
  if (cache[mode]) return cache[mode]!;
  const res = await fetch(GEO_URL[mode]);
  if (!res.ok) throw new Error(`failed to load ${GEO_URL[mode]}`);
  const data = (await res.json()) as GeoData;
  cache[mode] = data;
  return data;
}

/**
 * Load vn63d.json and enrich it the way the prototype's loadDist() did: rewrite every district id to
 * `d-<id>` (the check-in key scheme), and attach `region`, `pname` and `isDist` from the owning province
 * in vn63.json. Returns the enriched data plus a slug → display-name map for the province filter.
 */
export async function loadDistJson(geo63: GeoData): Promise<{ dist: DistData; provName: Record<string, string> }> {
  if (!distRaw) {
    const res = await fetch('/data/vn63d.json');
    if (!res.ok) throw new Error('failed to load vn63d.json');
    distRaw = (await res.json()) as DistData;
  }
  const byId = new Map(geo63.provinces.map((p) => [p.id, p]));
  const provName: Record<string, string> = Object.fromEntries(geo63.provinces.map((p) => [p.id, p.name]));
  const units: DistUnit[] = distRaw.units.map((u) => {
    const parent = byId.get(u.p);
    return { ...u, id: `d-${u.id}`, region: parent?.region, pname: parent?.name, isDist: true };
  });
  return { dist: { units, provs: distRaw.provs }, provName };
}
