// Type definitions mirroring the prototype's map JSON + check-in records.
// Ported verbatim from tripable-raw/web/index.html; do not "clean up" shapes —
// app logic depends on these exact fields (parts, partNames, prov, dname, _key ...).

export type Region = 'tdmnpb' | 'dbsh' | 'btb' | 'tn' | 'dnb' | 'dbscl';

export type MapMode = '63' | '34';
export type Level = 'tinh' | 'huyen';

export type BBox = [number, number, number, number]; // min-x, min-y, max-x, max-y

/** Province record shared by vn63.json and vn34.json. */
export interface Province {
  id: string;
  name: string;
  region: Region;
  city: number; // 1 if a trực thuộc trung ương province
  path: string;
  cx: number;
  cy: number;
  bbox: BBox;
  /** Present only in vn34.json — slug of the old province(s) this merges. */
  parts?: string[];
  /** Only in vn34.json — name for each part (may differ from current id). */
  partNames?: string[];
}

/** Island record (Hoàng Sa / Trường Sa). */
export interface Island {
  id: string;
  name: string;
  parent: string; // slug of the province that administrates it
  path: string;
  n: number; // island count for the dashed frame
  bbox: BBox;
}

/** A map document (vn63.json or vn34.json). */
export interface GeoData {
  viewBox: [number, number, number, number];
  provinces: Province[];
  islands: Island[];
}

/** District unit record from vn63d.json.
 * After loadDist() runs, `region`, `pname` and `isDist` are attached at runtime (they don't exist in the raw JSON). */
export interface DistUnit {
  id: string; // original numeric id (e.g. '001'); app rewrites to `d-<id>`
  name: string;
  type: string; // e.g. 'Quận', 'Huyện'
  p: string; // slug of the owning province
  path: string;
  cx: number;
  cy: number;
  bbox: BBox;
  /** Optional — districts that were merged into one cell (7 documented cases). */
  names?: string[];
  /** Runtime-added by loadDist(): region slug of the owning province. */
  region?: Region;
  /** Runtime-added by loadDist(): display name of the owning province. */
  pname?: string;
  /** Runtime-added by loadDist(): always true for units loaded from vn63d.json. */
  isDist?: boolean;
}

/** Per-province outline overlay used when showing the district level. */
export interface ProvOutline {
  path: string;
  bbox: BBox;
  n: number;
}

export interface DistData {
  units: DistUnit[];
  provs: Record<string, ProvOutline>;
}

/** Raw check-in record stored per key. */
export interface CheckInRecord {
  assetId: string | null;
  checkedAt: string; // ISO
  takenAt: string | null; // ISO (from EXIF) or today's date if absent
  gps: 'in' | 'out' | 'none' | 'skip';
  rating: number; // 0–5
  note: string;
  /** Present only for district records — slug of the owning province. */
  prov?: string;
  dname?: string; // district display name (so mode-63 can resolve without loading vn63d)
}

/** Effective record after data() derivation, carrying internal bookkeeping keys. */
export type EffectiveRecord = CheckInRecord & {
  _key: string;
  /** Set when the province was unlocked via a district check-in (mode 63). */
  _viaDist?: boolean;
  /** Set when mode-34 derived from an old-province check-in — source name if renamed. */
  _from?: string;
};

/** The `data()` function returns one EffectiveRecord per unit/island that is done. */
export type EffectMap = Record<string, EffectiveRecord>;
