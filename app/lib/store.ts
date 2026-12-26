// Client store that replaces the prototype's `window.claude.use('db'|'user'|'assets'|'downloads')`.
// Local, browser-only: check-ins persist to localStorage so demo/guest runs behave like a real session.
// NOTE (privacy): records never carry lat/lon — only assetId + a gps label. Coordinates are read
// client-side then discarded; they must not be written anywhere here or by callers.

import type { CheckInRecord } from './types';

type Listener = (snap: Snapshot) => void;
type ErrorListener = (err: unknown) => void;

export interface Snapshot {
  docs: Array<{ id: string; data(): Record<string, unknown> }>;
  metadata: { fromCache: boolean };
}

export interface DocRef<T = CheckInRecord> {
  set(data: T): Promise<void>;
  update(patch: Partial<T>): Promise<void>;
  delete(): Promise<void>;
  get(): Promise<T | undefined>;
}

export interface CollectionRef {
  doc(id: string): DocRef;
  onSnapshot(listener: Listener, onError?: ErrorListener): () => void; // returns unsubscribe
}

export type StoreResource = {
  db: () => CollectionRef;
  user: () => Promise<{ id: string; name: string; avatar: string }>;
  assets: () => AssetsApi;
  downloads: () => DownloadsApi;
};

export interface AssetsApi {
  upload(blob: Blob, meta?: { type?: string }): Promise<{ id: string }>;
  /** Serve a stored asset back to the browser as a data URL (local mock; mirrors a real serving endpoint). */
  open(id: string): Promise<string>;
  delete(id: string): Promise<void>;
}

export interface DownloadsApi {
  save({ filename, data }: { filename: string; data: Blob | string }): Promise<void>;
}

const PHOTOS_KEY = 'tripable-photos';
const CHECKINS_KEY = 'tripable-checkins';
const CONSENT_KEY = 'tripable-consent';

function photoStore() {
  const get = (): Record<string, string> => {
    if (typeof localStorage === 'undefined') return {};
    try {
      return JSON.parse(localStorage.getItem(PHOTOS_KEY) || '{}');
    } catch {
      return {};
    }
  };
  const set = (photos: Record<string, string>) => {
    if (typeof localStorage === 'undefined') return;
    // Let storage errors (quota) propagate so submit()'s catch can surface them via humanError().
    localStorage.setItem(PHOTOS_KEY, JSON.stringify(photos));
  };
  const toBase64 = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      if (typeof FileReader === 'undefined') return reject(new Error('no-file-reader'));
      const fr = new FileReader();
      fr.onloadend = () => resolve(String(fr.result));
      fr.onerror = () => reject(fr.error ?? new Error('decode'));
      fr.readAsDataURL(blob);
    });
  const fromBase64 = (b64: string): Promise<Blob> =>
    fetch(b64).then((r) => r.blob());
  return { get, set, toBase64, fromBase64 };
}

function downloadsApi(): DownloadsApi {
  return {
    save({ filename, data }) {
      // `data` may be a string (e.g. JSON payload) — wrap it in a Blob before creating an object URL.
      const url =
        typeof URL !== 'undefined' && URL.createObjectURL
          ? URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: 'application/json' }))
          : '';
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      // Keep the anchor and object URL alive briefly so Safari/mobile browsers finish starting the download.
      setTimeout(() => {
        a.remove();
        if (url) URL.revokeObjectURL(url);
      }, 1000);
      return Promise.resolve();
    },
  };
}

// In-memory collection backed by localStorage. Mirrors the prototype's doc/collection/onSnapshot surface.
function makeCollection(): CollectionRef {
  const listeners = new Set<Listener>();
  let fromCache = true;

  const readAll = (): Record<string, CheckInRecord> => {
    if (typeof localStorage === 'undefined') return {};
    try {
      const raw = localStorage.getItem(CHECKINS_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  };

  const persistAll = (all: Record<string, CheckInRecord>) => {
    if (typeof localStorage === 'undefined') return;
    // Propagate quota/storage errors — callers surface them; silently dropping a write
    // would report success while persisting nothing.
    localStorage.setItem(CHECKINS_KEY, JSON.stringify(all));
  };

  const notify = () => {
    const all = readAll();
    const docs = Object.keys(all).map((id) => ({ id, data: () => all[id] as unknown as Record<string, unknown> }));
    for (const l of listeners) {
      try {
        l({ docs, metadata: { fromCache } });
      } catch {
        /* a listener threw — let others run */
      }
    }
  };

  const doc = (id: string): DocRef => ({
    async set(data) {
      if (typeof localStorage === 'undefined') throw new Error('no-storage');
      fromCache = false;
      const all = readAll();
      all[id] = data;
      persistAll(all);
      notify();
    },
    async update(patch) {
      if (typeof localStorage === 'undefined') throw new Error('no-storage');
      fromCache = false;
      const all = readAll();
      all[id] = { ...(all[id] || {}), ...patch };
      persistAll(all);
      notify();
    },
    async delete() {
      if (typeof localStorage === 'undefined') throw new Error('no-storage');
      fromCache = false;
      const all = readAll();
      delete all[id];
      persistAll(all);
      notify();
    },
    async get() {
      return readAll()[id];
    },
  });

  return {
    doc,
    onSnapshot(listener, onError) {
      listeners.add(listener);
      try {
        notify();
      } catch (e) {
        if (onError) onError(e);
        else console.error(e);
      }
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

// Assets are owned per-account in the real backend; here they live in localStorage, so "ownership" is trivially enforced.
function assetsApi(): AssetsApi {
  const store = photoStore();
  return {
    async upload(blob, meta) {
      if (typeof URL === 'undefined') throw new Error('no-url');
      if (!blob || blob.size > 10 * 1024 * 1024) {
        throw Object.assign(new Error('too_large'), { code: 'too_large' });
      }
      const id = `ph_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
      const b64 = await store.toBase64(blob);
      const photos = store.get();
      photos[id] = b64;
      store.set(photos);
      return { id };
    },
    async open(id) {
      // The prototype served assets from a blob endpoint (`/_blob/{id}`); the local mock returns a data URL so
      // <img src> works directly. Coordinates are never part of this path — only the stored photo bytes.
      const photos = store.get();
      if (!photos[id]) throw Object.assign(new Error('not_found'), { code: 'not_found' });
      return photos[id];
    },
    async delete(id) {
      if (typeof localStorage === 'undefined') return;
      const photos = store.get();
      delete photos[id];
      store.set(photos);
    },
  };
}

// A single-account demo user so the UI can show a name/avatar in guest/live mode.
const DEMO_USER = { id: 'demo', name: 'Khách', avatar: '' };

export function makeStore(): StoreResource {
  // One collection per store: every db() handle shares the same listener set,
  // so a write through any handle notifies subscribers registered on another.
  const collection = makeCollection();
  return {
    db: () => collection,
    async user() {
      return DEMO_USER;
    },
    assets: assetsApi,
    downloads: downloadsApi,
  };
}

// Consent record stored by the app at _consent (kept here so callers stay backend-agnostic).
export interface ConsentRecord {
  v: string; // policy version
  at: string; // ISO timestamp
}
