// Central application state for the Tripmap rewrite. The prototype held everything in a single mutable
// global object `S` and imperatively re-rendered; here that same cohesive state lives in one reducer so it
// is explicit, serialisable, and testable. Components read derived values (data()/counts()/badges) from this
// state via the pure helpers in ./map-data — do not duplicate derivation logic in components.

import { DEMO_IDS } from './constants';
import type { Region } from './types';
import type { AssetsApi, DownloadsApi, CollectionRef, StoreResource } from './store';
import type { CheckInRecord, DistData, GeoData, MapMode, Level } from './types';
import type { MapState } from './map-data';

export interface PendingFile {
  id: string; // selected unit id
  key: string; // effective write key (old-province slug or `n-<id>`)
  file: File;
  url: string; // object URL for preview
  exif: { date?: string; lat?: number; lon?: number };
  gps: { status: 'in' | 'out' | 'none'; text: string };
  rating: number;
  note: string;
  busy: boolean;
  replace: boolean;
  agree: boolean;
  stamp: number;
}

export interface AppState extends MapState {
  mode: 'connecting' | 'guest' | 'demo' | 'live';
  selected: string | null; // currently open detail (unit id or island id)
  tab: 'progress' | 'list' | 'time';
  filter: { q: string; region: Region | 'all'; status: 'all' | 'done' | 'todo'; prov: 'all' | string };
  regionFocus: Region | null; // currently highlighted region chip, else null
  provFocus: string | null; // province slug when filtering districts by province, else null
  pending: PendingFile | null;
  err: string;
  confirmWipe: boolean;
  confirmDel: string | null; // detail id awaiting delete confirmation, else null
  demoData: Record<string, CheckInRecord>;
  checkins: Record<string, CheckInRecord>;
  consent: { v: string; at: string } | null;
  me: { id: string; name: string; avatar: string } | null;
  uid: string | null;
  db: CollectionRef | null;
  assets: AssetsApi | null;
  downloads: DownloadsApi;
  dist?: DistData; // full vn63d.json once loaded (map-data only needs `.units`)
  provName: Record<string, string>;
  toastT: number;
}

export type Action =
  | { type: 'SUBSCRIBE'; checkins: AppState['checkins']; consent: AppState['consent'] }
  | { type: 'CONNECT_MODE'; mode: AppState['mode']; me: AppState['me']; uid: AppState['uid']; db: AppState['db']; assets: AssetsApi | null; downloads: DownloadsApi }
  | { type: 'LOAD_GEO'; map: MapMode; geo: GeoData }
  | { type: 'LOAD_DIST'; dist: DistData; provName: Record<string, string> }
  | { type: 'SET_LEVEL'; level: Level; provFocus: string | null }
  | { type: 'SELECT'; id: string | null }
  | { type: 'SET_TAB'; tab: AppState['tab'] }
  | { type: 'SET_MAP'; map: MapMode }
  | { type: 'REGION_FOCUS'; region: AppState['regionFocus'] }
  | { type: 'FILTER'; key: keyof AppState['filter']; value: unknown }
  | { type: 'PENDING_SET'; pending: PendingFile }
  | { type: 'PENDING_CLEAR' }
  | { type: 'SET_ERR'; err: string }
  | { type: 'TOGGLE_DEMO'; demo: boolean }
  | { type: 'CONFIRM_WIPE'; value: boolean }
  | { type: 'CONFIRM_DEL'; id: string | null }
  | { type: 'PENDING_BUSY'; busy: boolean };

/** Guest-mode sample world, mirroring the prototype's makeDemo() so the map reads as populated. */
export function initialDemoData(): Record<string, CheckInRecord> {
  const out: Record<string, CheckInRecord> = {};
  for (let i = 0; i < DEMO_IDS.length; i++) {
    const dt = new Date(2025, 0, 6 + i * 14, 9, 30);
    out[DEMO_IDS[i]] = { assetId: null, checkedAt: dt.toISOString(), takenAt: dt.toISOString().slice(0, 19), gps: i % 3 ? 'in' : 'none', rating: 3 + (i % 3), note: '' };
  }
  return out;
}

export function createInitialState(store: StoreResource): AppState {
  return {
    map: '63',
    level: 'tinh',
    geo: null as unknown as GeoData,
    demo: false,
    guest: true,
    demoData: initialDemoData(),
    checkins: {},
    consent: null,
    mode: 'connecting',
    selected: null,
    tab: 'progress',
    filter: { q: '', region: 'all', status: 'all', prov: 'all' },
    regionFocus: null,
    provFocus: null,
    pending: null,
    err: '',
    confirmWipe: false,
    confirmDel: null,
    me: null,
    uid: null,
    db: null,
    assets: store.assets(),
    downloads: store.downloads(),
    provName: {},
    toastT: 0,
  };
}

export function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'SUBSCRIBE':
      return { ...state, checkins: action.checkins, consent: action.consent };
    case 'CONNECT_MODE':
      // Guest is derived from connectivity: a connected store is live (guest=false); demo is the
      // separate demo flag that switches effectiveRecords() to the read-only demoData world.
      return { ...state, mode: action.mode, guest: action.mode !== 'live', me: action.me, uid: action.uid, db: action.db, assets: action.assets, downloads: action.downloads };
    case 'LOAD_GEO':
      return { ...state, map: action.map, geo: action.geo };
    case 'LOAD_DIST':
      return { ...state, dist: action.dist, provName: action.provName };
    case 'SET_LEVEL':
      // Returning to province view clears the district-level focus; entering district view applies the requested focus.
      if (action.level === 'tinh') {
        return { ...state, level: 'tinh', provFocus: null };
      }
      return { ...state, level: 'huyen', provFocus: action.provFocus };
    case 'SELECT':
      // A fresh selection cancels any pending upload and errors (mirrors the prototype's select()).
      if (action.id !== state.selected) {
        return { ...state, selected: action.id, pending: null, err: '', confirmDel: null, confirmWipe: false };
      }
      return { ...state, selected: null };
    case 'SET_TAB':
      return { ...state, tab: action.tab };
    case 'SET_MAP':
      // Switching 63/34 resets the map to province level with a fresh demo world (demoData is mode-agnostic).
      return { ...state, map: action.map, level: 'tinh', provFocus: null, selected: null, dist: undefined, provName: {}, regionFocus: null };
    case 'REGION_FOCUS':
      return { ...state, regionFocus: action.region };
    case 'FILTER':
      return { ...state, filter: { ...state.filter, [action.key]: action.value } };
    case 'PENDING_SET':
      return { ...state, pending: action.pending };
    case 'PENDING_CLEAR':
      return { ...state, pending: null };
    case 'SET_ERR':
      return { ...state, err: action.err };
    case 'TOGGLE_DEMO':
      return { ...state, demo: action.demo };
    case 'CONFIRM_WIPE':
      return { ...state, confirmWipe: action.value };
    case 'CONFIRM_DEL':
      return { ...state, confirmDel: action.id };
    case 'PENDING_BUSY':
      return state.pending ? { ...state, pending: { ...state.pending, busy: action.busy } } : state;
    default:
      return state;
  }
}
