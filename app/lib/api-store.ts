// Client store backed by the Next.js PostgreSQL API routes (/api/checkins, /api/photos, /api/me/consent).
// Mirrors the StoreResource contract from ./store so ControlPanel and DetailView work identically.

import type { AssetsApi, CollectionRef, ConsentRecord, DownloadsApi, Snapshot, StoreResource } from './store';
import type { CheckInRecord } from './types';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  avatar: string;
}

class ApiError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

async function parseError(res: Response): Promise<ApiError> {
  const data = (await res.json().catch(() => null)) as { error?: string; message?: string } | null;
  if (data?.error) return new ApiError(data.error, data.message || data.error);
  if (res.status === 413) return new ApiError('too_large', 'Ảnh quá lớn.');
  if (res.status === 415) return new ApiError('unsupported_type', 'Định dạng ảnh này chưa được hỗ trợ.');
  if (res.status === 401) return new ApiError('invalid_argument', 'Phiên đăng nhập đã hết hạn.');
  return new ApiError('server_error', 'Có lỗi khi lưu. Hãy thử lại.');
}

function makeDownloads(): DownloadsApi {
  return {
    save({ filename, data }) {
      const url =
        typeof URL !== 'undefined' && URL.createObjectURL
          ? URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: 'application/json' }))
          : '';
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        a.remove();
        if (url) URL.revokeObjectURL(url);
      }, 1000);
      return Promise.resolve();
    },
  };
}

function makeAssets(): AssetsApi {
  return {
    async upload(blob, meta) {
      const form = new FormData();
      const type = meta?.type || blob.type || 'image/jpeg';
      const file = blob instanceof File ? blob : new File([blob], 'photo.jpg', { type });
      form.append('file', file);
      const res = await fetch('/api/photos', { method: 'POST', body: form });
      if (!res.ok) throw await parseError(res);
      return (await res.json()) as { id: string };
    },
    async open(id) {
      return `/api/photos/${encodeURIComponent(id)}`;
    },
    async delete(id) {
      const res = await fetch(`/api/photos/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!res.ok && res.status !== 404) throw await parseError(res);
    },
  };
}

export async function fetchSessionUser(): Promise<AuthUser | null> {
  try {
    const res = await fetch('/api/me', { cache: 'no-store' });
    if (!res.ok) return null;
    return (await res.json()) as AuthUser;
  } catch {
    return null;
  }
}

export function makeApiStore(user: AuthUser): StoreResource {
  const listeners = new Set<{ cb: (snap: Snapshot) => void; err?: (err: unknown) => void }>();
  let checkins: Record<string, CheckInRecord> = {};
  let consent: ConsentRecord | null = null;
  let loaded = false;

  const makeSnapshot = (): Snapshot => {
    const docs: Snapshot['docs'] = Object.entries(checkins).map(([id, v]) => ({
      id,
      data: () => ({ ...v }) as unknown as Record<string, unknown>,
    }));
    if (consent) {
      docs.push({
        id: '_consent',
        data: () => ({ ...consent }) as unknown as Record<string, unknown>,
      });
    }
    return { docs, metadata: { fromCache: false } };
  };

  const emit = () => {
    const snap = makeSnapshot();
    for (const l of listeners) l.cb(snap);
  };

  const ensureLoaded = async () => {
    if (loaded) return;
    const res = await fetch('/api/checkins', { cache: 'no-store' });
    if (!res.ok) throw await parseError(res);
    const data = (await res.json()) as { checkins: Record<string, CheckInRecord>; consent: ConsentRecord | null };
    checkins = data.checkins || {};
    consent = data.consent || null;
    loaded = true;
  };

  const collection: CollectionRef = {
    doc(id: string) {
      return {
        async set(data: CheckInRecord) {
          if (id === '_consent') {
            const payload = data as unknown as ConsentRecord;
            const res = await fetch('/api/me/consent', {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload),
            });
            if (!res.ok) throw await parseError(res);
            consent = (await res.json()) as ConsentRecord;
            emit();
            return;
          }
          const res = await fetch(`/api/checkins/${encodeURIComponent(id)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
          });
          if (!res.ok) throw await parseError(res);
          checkins = { ...checkins, [id]: { ...data } };
          emit();
        },
        async update(patch: Partial<CheckInRecord>) {
          if (id === '_consent') {
            const next = { ...(consent ?? { v: '', at: new Date().toISOString() }), ...(patch as unknown as Partial<ConsentRecord>) };
            const res = await fetch('/api/me/consent', {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(next),
            });
            if (!res.ok) throw await parseError(res);
            consent = (await res.json()) as ConsentRecord;
            emit();
            return;
          }
          const res = await fetch(`/api/checkins/${encodeURIComponent(id)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(patch),
          });
          if (!res.ok) throw await parseError(res);
          if (checkins[id]) {
            checkins = { ...checkins, [id]: { ...checkins[id], ...patch } };
            emit();
          }
        },
        async delete() {
          if (id === '_consent') {
            const res = await fetch('/api/me/consent', { method: 'DELETE' });
            if (!res.ok) throw await parseError(res);
            consent = null;
            emit();
            return;
          }
          const res = await fetch(`/api/checkins/${encodeURIComponent(id)}`, { method: 'DELETE' });
          if (!res.ok) throw await parseError(res);
          const next = { ...checkins };
          delete next[id];
          checkins = next;
          emit();
        },
        async get() {
          await ensureLoaded();
          if (id === '_consent') return consent as unknown as CheckInRecord | undefined;
          return checkins[id] ? { ...checkins[id] } : undefined;
        },
      };
    },
    onSnapshot(cb, onError) {
      const entry = { cb, err: onError };
      listeners.add(entry);
      void ensureLoaded()
        .then(() => {
          if (listeners.has(entry)) cb(makeSnapshot());
        })
        .catch((err) => {
          if (listeners.has(entry)) onError?.(err);
        });
      return () => {
        listeners.delete(entry);
      };
    },
  };

  return {
    db: () => collection,
    async user() {
      return { id: user.id, name: user.name, avatar: user.avatar };
    },
    assets: makeAssets,
    downloads: makeDownloads,
  };
}
