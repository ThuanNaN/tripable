// Pure domain logic ported verbatim from tripable-raw/web/index.html (the `data()` block).
// The prototype held everything in a global state object `S`; here state is threaded explicitly so the
// functions are testable and memoizable with React.useMemo. Do not "improve" the derivation rules — they
// encode the 63/34 mode semantics and district→province unlocking that must match the reference exactly.

import { REG, POLICY_V } from './constants';
import type { Region, CheckInRecord, DistUnit, EffectMap, EffectiveRecord, GeoData, MapMode, Level } from './types';

/** Public state needed by the derivation rules. Mirrors the prototype's `S` fields. */
export interface MapState {
  map: MapMode;
  level: Level;
  geo: GeoData;
  dist?: DistDataField;
  demo: boolean;
  guest: boolean;
  /** Raw check-in records used when in demo/guest mode. */
  demoData: Record<string, CheckInRecord>;
  /** Raw check-in records used in live mode. */
  checkins: Record<string, CheckInRecord>;
  consent?: { v: string; at: string } | null;
}

/** `S.dist` is only present once vn63d.json finishes loading. */
export interface DistDataField {
  units: DistUnit[];
}

const rawNow = (S: MapState): Record<string, CheckInRecord> => (S.demo || S.guest) ? S.demoData : S.checkins;

/** Whether the map is currently showing the district level. */
export const hLevel = (S: MapState): boolean => S.map === '63' && S.level === 'huyen' && !!S.dist;

/** The units being counted right now — districts when at district level, provinces otherwise. */
export const curUnits = (S: MapState): DistUnit[] | GeoData['provinces'] => hLevel(S) ? (S.dist!.units as unknown as DistUnit[]) : S.geo.provinces;

const recordTime = (r: CheckInRecord): string => r.takenAt || r.checkedAt || '';

/**
 * Derive the effective check-in record per unit/island for the current mode + level.
 * Ported verbatim from `data()`. Returns `{}` when nothing is done yet (callers treat it as "nothing").
 */
export function effectiveRecords(S: MapState): EffectMap {
  const raw = rawNow(S);
  if (!raw) return {};
  const lv = hLevel(S);
  const v: EffectMap = {};

  S.geo.islands.forEach((i) => {
    if (raw[i.id]) v[i.id] = { ...raw[i.id], _key: i.id };
  });

  if (lv) {
    S.dist!.units.forEach((u) => {
      if (raw[u.id]) v[u.id] = { ...raw[u.id], _key: u.id };
    });
    return v;
  }

  // Effective record per old province (mode 63): own check-in, or derived from the newest district check-in in that province.
  const dprov: Record<string, { r: CheckInRecord; k: string }> = {};
  for (const k in raw) {
    if (k.slice(0, 2) === 'd-') {
      const r = raw[k];
      if (r && r.prov && (!dprov[r.prov] || recordTime(r) > recordTime(dprov[r.prov].r))) {
        dprov[r.prov] = { r, k };
      }
    }
  }

  const eff = (slug: string): EffectiveRecord | null => {
    if (raw[slug]) return { ...raw[slug], _key: slug };
    const dp = dprov[slug];
    return dp ? { ...dp.r, _key: dp.k, _viaDist: true } : null;
  };

  S.geo.provinces.forEach((p) => {
    if (S.map === '63') {
      const e = eff(p.id);
      if (e) v[p.id] = e;
      return;
    }
    // Mode 34: a merged province unlocks with its own `n-<id>` record, or from any old province inside it.
    const own = raw['n-' + p.id];
    if (own) {
      v[p.id] = { ...own, _key: 'n-' + p.id };
      return;
    }
    // Collect the newest-derivable part so TS keeps the tuple type outside the closure.
    const parts: Array<{ r: EffectiveRecord; name: string }> = [];
    (p.parts || []).forEach((o, i) => {
      const r = eff(o);
      if (r && p.partNames![i]) parts.push({ r, name: p.partNames![i] });
    });
    let best: { r: EffectiveRecord; name: string } | null = null;
    for (const cand of parts) {
      if (!best || recordTime(cand.r) > recordTime(best.r)) best = cand;
    }
    // Keep the SOURCE record's key (old slug / d-<id>): edits and deletes must hit the real
    // doc that unlocked this merged province, not a synthetic `n-<id>` doc that doesn't exist.
    if (best) v[p.id] = { ...best.r, _key: best.r._key, _from: best.name !== p.name ? best.name : '' };
  });

  return v;
}

/**
 * Build the record persisted for a check-in. District records carry `prov` + `dname`
 * (the mode-63 derivation in effectiveRecords keys off `prov`); provinces and islands
 * do not. Never includes lat/lon — only the gps label.
 */
export function checkinPayload(
  unit: { id: string; name: string; isDist?: boolean; p?: string; parent?: string },
  base: Omit<CheckInRecord, 'prov' | 'dname'>,
): CheckInRecord {
  if (unit.isDist && unit.p) return { ...base, prov: unit.p, dname: unit.name };
  return { ...base };
}

/** Key under which to write a check-in for the given unit. */
export function writeKeyFor(it: { id: string; isDist?: boolean; parent?: string; parts?: string[] }, map: MapMode): string {
  if (it.isDist || it.parent || map === '63') return it.id; // `id` placeholder — caller passes real id
  return it.parts!.length === 1 ? it.parts![0] : 'n-' + it.id;
}

/** Consent gate: must not be asking to upload while consent is stale/absent. */
export const needConsent = (S: MapState): boolean => !S.consent || S.consent.v !== POLICY_V;

/**
 * Write gate (prototype's writeBlock): check-ins only persist in live mode and
 * outside demo. Guest/demo modes read demoData read-only. Structural type so
 * both MapState-shaped projections and AppState can use it.
 */
export function canWrite(S: { mode: string; demo: boolean }): boolean {
  return S.mode === 'live' && !S.demo;
}

/** True if the given unit has a done record in the current mode/level. */
export const done = (id: string, S: MapState): boolean => !!effectiveRecords(S)[id];

interface Counts {
  n: number;
  N: number;
  per: Record<string, { done: number; total: number }>;
}

/** Counts of done units overall and per region. */
export function counts(S: MapState): Counts {
  const per: Record<string, { done: number; total: number }> = {};
  for (const r in REG) per[r] = { done: 0, total: 0 };
  const U = curUnits(S);
  let n = 0;
  for (const u of U) {
    // `u.region` is a runtime-injected field on DistUnit and a required field on Province.
    const region = (u as { region?: Region }).region ?? 'tdmnpb';
    per[region].total++;
    if (done(u.id, S)) {
      per[region].done++;
      n++;
    }
  }
  return { n, N: U.length, per };
}

/** Per-province district progress for the district level. */
export function distByProv(S: MapState): Record<string, { total: number; done: number; left: DistUnit[] }> {
  const raw = rawNow(S);
  const bp: Record<string, { total: number; done: number; left: DistUnit[] }> = {};
  if (!S.dist) return bp;
  S.dist.units.forEach((u) => {
    const b = bp[u.p] || (bp[u.p] = { total: 0, done: 0, left: [] });
    b.total++;
    if (raw[u.id]) b.done++;
    else b.left.push(u);
  });
  return bp;
}

export interface Badge {
  name: string;
  mark: string;
  got: boolean;
  hint: string;
  color?: string;
}

/** The list of badges to render, plus which provinces/cities count toward the "all cities" badge. */
export function badges(S: MapState): Badge[] {
  const c = counts(S);
  const lv = hLevel(S);
  const w = lv ? 'huyện' : 'tỉnh';
  const L: Badge[] = [];
  const ms = lv
    ? [1, 10, 50, 100, 250, 500, c.N]
    : c.N === 63
      ? [1, 10, 25, 50, 63]
      : [1, 10, 20, 30, 34];
  ms.forEach((k, i) => L.push({ name: i === 0 ? 'Khởi hành' : k === c.N ? `Đủ ${k} ${w}` : `${k} ${w}`, mark: String(k), got: c.n >= k, hint: `Check-in ${k} ${w}` }));
  for (const [r, reg] of Object.entries(REG)) L.push({ name: reg.s, mark: reg.m, got: c.per[r].done === c.per[r].total, hint: `Đủ ${c.per[r].total} ${w}`, color: 'var(' + reg.c + ')' });
  if (lv) {
    const full = Object.values(distByProv(S)).filter((x) => x.done === x.total).length;
    L.push({ name: 'Trọn 1 tỉnh', mark: '1 TỈNH', got: full >= 1, hint: 'Đi hết các huyện của một tỉnh' });
    L.push({ name: 'Trọn 5 tỉnh', mark: '5 TỈNH', got: full >= 5, hint: 'Đi hết các huyện của năm tỉnh' });
  } else {
    const cities = S.geo.provinces.filter((p) => p.city);
    L.push({ name: `${cities.length} thành phố`, mark: `${cities.length} TP`, got: cities.every((p) => done(p.id, S)), hint: cities.map((p) => p.name).join(', ') });
  }
  L.push({ name: 'Biển đảo', mark: 'ĐẢO', got: done('hoang-sa', S) || done('truong-sa', S), hint: 'Check-in một quần đảo' });
  return L;
}
