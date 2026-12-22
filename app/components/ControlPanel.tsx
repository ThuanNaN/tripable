'use client';

// Side-panel orchestrator for Tripmap. Owns the reducer-driven UI (mode switch, tabs, filters) and every async
// write flow — pickFile / submit / saveField / removeCheckin / downloadPhoto / wipeAll / exportData — by calling the
// local store APIs already threaded onto state (db / assets / downloads). Child views are presentational: they take
// derived rows + callbacks, never read app state directly. This mirrors the prototype's render()/write* block in
// tripable-raw/web/index.html, split across ../ControlPanel/*View.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Dispatch } from 'react';
import type { AppState, Action, PendingFile } from '../lib/app-state';
import type { CollectionRef } from '../lib/store';
import { counts, badges, distByProv, effectiveRecords, writeKeyFor, needConsent, canWrite, checkinPayload, hLevel } from '../lib/map-data';
import { REG, POLICY_V } from '../lib/constants';
import type { CheckInRecord, DistUnit, Island, Province } from '../lib/types';
import { readExifFile, exifToLocal } from '../lib/exif';
import { judgeGPS } from '../lib/gps-classify';
import { compressImage } from '../lib/compress-image';
import { exportMapPng } from '../lib/export-png';
import Toast from './map/Toast';
import ListView, { type ListItem } from './ControlPanel/ListView';
import TimeView, { type TimelineItem } from './ControlPanel/TimeView';
import DetailView from './DetailView';

export default function ControlPanel({ state, dispatch }: { state: AppState; dispatch: Dispatch<Action> }) {
  const [toast, setToast] = useState('');
  const [assetUrls, setAssetUrls] = useState<Record<string, string>>({});
  const toastTimer = useRef<number | null>(null);

  // ---- write flows (async) — ported from the prototype's submit()/pickFile()... Photo bytes are compressed on the
  // client and uploaded via store.assets; only the gps *label* (never coordinates) is written to a check-in. ----

  const toastMsg = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 2600);
  }, []);

  const humanError = useCallback((e: unknown): string => {
    const err = e as { code?: string; message?: string; name?: string };
    const c = err && err.code;
    if (err && err.message === 'decode') return 'Không đọc được ảnh này. Hãy thử JPG, PNG hoặc WebP.';
    if (c === 'too_large') return 'Ảnh quá lớn. Hãy chọn ảnh nhỏ hơn.';
    if (c === 'quota_or_state' || c === 'quota_exceeded' || err?.name === 'QuotaExceededError') return 'Kho lưu ảnh của ứng dụng đã đầy.';
    if (c === 'rate_limited' || c === 'resource_exhausted') return 'Thao tác quá nhanh, hãy thử lại sau ít giây.';
    if (c === 'unsupported_type') return 'Định dạng ảnh này chưa được hỗ trợ.';
    if (c === 'invalid_argument') return 'Bạn chưa có quyền ghi dữ liệu. Cần quyền Contributor trở lên.';
    return 'Có lỗi khi lưu. Hãy thử lại.';
  }, []);

  // Find the currently selected unit (province / district / island) by id, for write flows that need its geometry.
  const findUnit = useCallback(
    (id: string): Province | DistUnit | Island | undefined => {
      if (state.dist?.units.some((u) => u.id === id)) return state.dist.units.find((u) => u.id === id);
      const p = state.geo.provinces.find((x) => x.id === id);
      if (p) return p;
      return state.geo.islands.find((x) => x.id === id);
    },
    [state.dist, state.geo],
  );

  // Write a check-in record for `key` via the local DB. Coordinates are never persisted — only gps + assetId.
  const persist = useCallback(
    async (db: CollectionRef, key: string, rec: Partial<CheckInRecord>) => {
      await db.doc(key).set(rec as unknown as CheckInRecord);
    },
    [],
  );

  const pickFile = useCallback(
    async (unitId: string, file: File, replace: boolean) => {
      if (!file) return;
      if (!/^image\//.test(file.type) && !/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)) {
        dispatch({ type: 'SET_ERR', err: 'Chỉ nhận tệp ảnh (JPG, PNG, WebP, HEIC).' });
        return;
      }
      if (file.size > 30 * 1024 * 1024) {
        dispatch({ type: 'SET_ERR', err: 'Ảnh lớn hơn 30 MB. Hãy chọn ảnh nhỏ hơn.' });
        return;
      }
      const unit = findUnit(unitId);
      if (!unit) return;
      // Read EXIF (date + lat/lon) only to classify GPS; coordinates are discarded immediately, never stored.
      const exif = await readExifFile(file);
      const gps = judgeGPS(
        { id: unit.id, name: unit.name, parent: 'parent' in unit ? (unit as Island).parent : undefined, path: unit.path },
        exif.lat != null ? { lat: exif.lat, lon: exif.lon } : null,
        state.geo.provinces,
      );
      dispatch({
        type: 'PENDING_SET',
        pending: {
          id: unit.id,
          key: writeKeyFor(unit, state.map),
          file,
          url: URL.createObjectURL(file),
          exif,
          gps,
          rating: replace ? 0 : 0,
          note: '',
          busy: false,
          replace: !!replace,
          agree: false,
          stamp: Date.now(),
        } as PendingFile,
      });
    },
    [dispatch, findUnit, state.map, state.geo],
  );

  const submit = useCallback(
    async (P: PendingFile) => {
      if (!P || P.busy) return;
      const unit = findUnit(P.id);
      if (!unit) return;
      // writeBlock(): persist only in live mode, outside demo (guest/demo read demoData read-only).
      if (!canWrite(state)) {
        dispatch({ type: 'SET_ERR', err: state.demo ? 'Đang xem dữ liệu mẫu. Thoát chế độ mẫu để check-in thật.' : 'Chưa kết nối được tài khoản nên chưa lưu được.' });
        return;
      }
      if (!state.db || !state.assets) {
        dispatch({ type: 'SET_ERR', err: 'Chưa kết nối được tài khoản nên chưa lưu được.' });
        return;
      }
      if (needConsent(state) && !P.agree) {
        dispatch({ type: 'SET_ERR', err: 'Hãy xác nhận đã đọc chính sách và điều khoản.' });
        return;
      }
      const key = writeKeyFor(unit, state.map);
      const old = state.checkins[key];
      dispatch({ type: 'PENDING_BUSY', busy: true });
      let up: { id: string } | undefined;
      try {
        if (needConsent(state)) await state.db!.doc('_consent').set({ v: POLICY_V, at: new Date().toISOString() } as unknown as CheckInRecord);
        const blob = await compressImage(P.file);
        up = await state.assets!.upload(blob, { type: 'image/jpeg' });
        // PRIVACY: only the gps label + assetId are written. lat/lon were read client-side then discarded.
        // District payloads carry prov/dname so province derivation can fire (see checkinPayload).
        await persist(state.db!, key, checkinPayload(unit, {
          assetId: up.id,
          checkedAt: P.replace && old ? old.checkedAt : new Date().toISOString(),
          takenAt: exifToLocal(P.exif.date),
          gps: P.gps.status,
          rating: P.rating,
          note: P.note.trim(),
        }));
        if (old && old.assetId && old.assetId !== up.id) {
          try { await state.assets.delete(old.assetId); } catch {}
        }
        dispatch({ type: 'PENDING_CLEAR' });
        toastMsg(`Đã mở khóa ${unit.name}!`);
      } catch (e) {
        if (up && e && (e as { code?: string }).code === 'too_large') {
          try { await state.assets.delete(up.id); } catch {}
        }
        dispatch({ type: 'PENDING_BUSY', busy: false });
        dispatch({ type: 'SET_ERR', err: humanError(e) });
      }
    },
    [dispatch, findUnit, persist, toastMsg, humanError, state],
  );

  const saveField = useCallback(
    async (key: string, patch: Partial<CheckInRecord>) => {
      if (!canWrite(state)) return;
      try {
        await state.db!.doc(key).update(patch);
      } catch (e) {
        dispatch({ type: 'SET_ERR', err: humanError(e as unknown) });
      }
    },
    [dispatch, state, humanError],
  );

  const removeCheckin = useCallback(
    async (key: string) => {
      if (!canWrite(state)) return; // guest/demo are read-only
      const old = state.checkins[key];
      dispatch({ type: 'CONFIRM_DEL', id: null });
      try {
        await state.db!.doc(key).delete();
        if (old && old.assetId && state.assets) {
          try { await state.assets.delete(old.assetId); } catch {}
        }
        toastMsg('Đã xóa check-in');
      } catch (e) {
        dispatch({ type: 'SET_ERR', err: humanError(e as unknown) });
      }
    },
    [dispatch, state, toastMsg, humanError],
  );

  const downloadPhoto = useCallback(
    async (ck: CheckInRecord, unitId: string) => {
      if (!ck.assetId) return;
      try {
        // assets.open() returns a data URL for the stored photo bytes — never coordinates. Save that Blob.
        const url = await state.assets!.open(ck.assetId);
        const res = await fetch(url);
        await state.downloads.save({ filename: `tripmap-${unitId}.jpg`, data: await res.blob() });
      } catch (e) {
        if (!(e as { code?: string }) || (e as { code?: string }).code !== 'declined') toastMsg('Chưa tải được ảnh');
      }
    },
    [state, toastMsg],
  );

  const wipeAll = useCallback(async () => {
    if (!canWrite(state)) return; // guest/demo are read-only
    dispatch({ type: 'CONFIRM_WIPE', value: false });
    try {
      for (const [k, ck] of Object.entries(state.checkins)) {
        await state.db!.doc(k).delete();
        if (ck && ck.assetId && state.assets) {
          try { await state.assets.delete(ck.assetId); } catch {}
        }
      }
      await state.db!.doc('_consent').delete();
      toastMsg('Đã xóa toàn bộ dữ liệu');
    } catch (e) {
      dispatch({ type: 'SET_ERR', err: humanError(e as unknown) });
    }
  }, [dispatch, state, toastMsg, humanError]);

  const exportData = useCallback(async () => {
    if (!canWrite(state)) return;
    const out = { app: 'Tripmap', exportedAt: new Date().toISOString(), consent: state.consent, checkins: state.checkins };
    try {
      await state.downloads.save({ filename: 'tripmap-du-lieu-cua-toi.json', data: JSON.stringify(out, null, 2) });
    } catch (e) {
      if (!(e as { code?: string }) || (e as { code?: string }).code !== 'declined') toastMsg('Chưa tải được dữ liệu');
    }
  }, [state, toastMsg]);

  // ---- derived lists for the presentational child views ----

  const effective = useMemo(() => effectiveRecords(state), [state]);
  const c = useMemo(() => counts(state), [state]);
  const badgeList = useMemo(() => badges(state), [state]);
  const exportPng = useCallback(async () => {
    if (!state.geo) return;
    try {
      const blob = await exportMapPng({
        map: state.map,
        level: state.level,
        base: { x: state.geo.viewBox[0], y: state.geo.viewBox[1], w: state.geo.viewBox[2], h: state.geo.viewBox[3] },
        provinces: state.geo.provinces,
        islands: state.geo.islands,
        dist: state.dist ? { units: state.dist.units } : undefined,
        counts: c,
        effective,
      });
      await state.downloads.save({ filename: 'tripmap-ban-do.png', data: blob });
      toastMsg('Đã xuất bản đồ PNG');
    } catch (e) {
      toastMsg('Chưa xuất được bản đồ');
    }
  }, [state, c, toastMsg]);


  // Cities tab rows: provinces (or districts at district level) + islands, filtered by
  // the search box / region chips / status / province select in the list toolbar.
  const cityRows = useMemo<ListItem[]>(() => {
    const base: Array<Province | DistUnit | Island> = hLevel(state)
      ? [...state.dist!.units, ...state.geo.islands]
      : [...state.geo.provinces, ...state.geo.islands];
    const f = state.filter;
    const q = f.q.trim().toLowerCase();
    return base
      .filter((it) => {
        if (q && !it.name.toLowerCase().includes(q)) return false;
        if (f.region !== 'all' && ('region' in it ? (it as Province).region !== f.region : true)) return false;
        if (f.status === 'done' && !effective[it.id]) return false;
        if (f.status === 'todo' && effective[it.id]) return false;
        if (hLevel(state) && f.prov !== 'all' && ('p' in it ? (it as DistUnit).p !== f.prov : true)) return false;
        return true;
      })
      .map((it) => ({
        id: it.id,
        name: it.name,
        sub: 'pname' in it ? (it as DistUnit).pname : undefined,
        region: 'region' in it ? (it as Province).region : undefined,
        doneAt: effective[it.id] && (effective[it.id].takenAt || effective[it.id].checkedAt) || undefined,
      }));
  }, [state, effective]);

  // Timeline rows (assetId kept internal so TimeView can resolve it into assetUrl below).
  const timeRows = useMemo<Array<TimelineItem & { assetId: string | null }>>(() => {
    return Object.keys(effective)
      .map((id) => ({ id, ck: effective[id] }))
      .sort((a, b) => (b.ck.takenAt || b.ck.checkedAt).localeCompare(a.ck.takenAt || a.ck.checkedAt))
      .slice(0, 60)
      .map(({ id, ck }) => ({
        id,
        name: findUnit(id)?.name || id,
        sub: (findUnit(id) as DistUnit | undefined)?.pname,
        date: ck.takenAt || ck.checkedAt,
        rating: ck.rating,
        note: ck.note,
        assetId: ck.assetId ?? null,
      }));
  }, [effective, findUnit]);

  // Resolve each distinct asset id to a data URL once; TimeView renders the resolved url when present.
  useEffect(() => {
    let cancelled = false;
    const ids = Array.from(new Set(timeRows.map((r) => r.assetId).filter((x): x is string => !!x)));
    if (!ids.length || !state.assets) return;
    Promise.all(ids.map((id) => state.assets!.open(id)))
      .then((urls) => {
        if (cancelled) return;
        setAssetUrls(Object.fromEntries(ids.map((id, i) => [id, urls[i]])));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [timeRows, state.assets]);

  const timeRowsWithUrl: TimelineItem[] = timeRows.map((r) => ({ ...r, assetUrl: r.assetId ? assetUrls[r.assetId] : undefined }));

  // ---- presentational sub-views ----

  if (state.selected) {
    const unit = findUnit(state.selected);
    if (!unit) return null;
    return (
      <DetailView
        state={state}
        unit={unit}
        effective={effective[state.selected]}
        pending={state.pending}
        confirmDel={state.confirmDel === state.selected}
        assets={state.assets}
        needConsent={needConsent(state)}
        onPickFile={pickFile}
        onSubmit={submit}
        onCancelPending={() => dispatch({ type: 'PENDING_CLEAR' })}
        onSaveField={saveField}
        onRequestDelete={(key) => dispatch({ type: 'CONFIRM_DEL', id: key })}
        onCancelDelete={() => dispatch({ type: 'CONFIRM_DEL', id: null })}
        onRemoveCheckin={removeCheckin}
        onDownloadPhoto={downloadPhoto}
        onShowDistricts={(provinceId) => dispatch({ type: 'SET_LEVEL', level: 'huyen', provFocus: provinceId })}
        onShowProvince={() => dispatch({ type: 'SET_LEVEL', level: 'tinh', provFocus: null })}
        onClearErr={() => dispatch({ type: 'SET_ERR', err: '' })}
        onClose={() => dispatch({ type: 'SELECT', id: null })}
      />
    );
  }

  const showProgress = state.tab === 'progress';
  const showList = state.tab === 'list';
  const showTime = state.tab === 'time';
  const real = canWrite(state);
  const h = hLevel(state);

  return (
    <div className="side">
      {/* Header: brand + mode switch */}
      <header className="top">
        <div className="brand">
          <b>Tripmap</b>
          <small>{h ? 'Cấp huyện' : `${state.map === '63' ? '63 tỉnh' : '34 tỉnh'}`}</small>
        </div>
        <div className="top-actions">
          <button type="button" className="btn sm" aria-pressed={state.demo} onClick={() => dispatch({ type: 'TOGGLE_DEMO', demo: !state.demo })}>
            {state.demo ? 'Đang xem mẫu' : 'Dữ liệu mẫu'}
          </button>
          <div className="seg" role="group" aria-label="Chế độ bản đồ">
            {(['63', '34'] as const).map((m) => (
              <button key={m} type="button" aria-pressed={state.map === m} onClick={() => dispatch({ type: 'SET_MAP', map: m })}>{m} tỉnh</button>
            ))}
          </div>
        </div>
      </header>

      {/* Tabs */}
      <nav className="tabs" role="tablist">
        {['progress', 'list', 'time'].map((t) => (
          <button key={t} type="button" aria-selected={state.tab === t} onClick={() => dispatch({ type: 'SET_TAB', tab: t as AppState['tab'] })}>
            {t === 'progress' ? 'Tiến độ' : t === 'list' ? 'Tỉnh thành' : 'Hành trình'}
          </button>
        ))}
      </nav>

      <div id="view">
        {/* Progress */}
        {showProgress && (
          <div className="sec">
            <div className="hero">
              <div className="ring">
                <svg viewBox="0 0 120 120" aria-hidden="true">
                  <circle className="bgc" cx={60} cy={60} r={52} />
                  <circle className="fgc" cx={60} cy={60} r={52} strokeDasharray={`${(2 * Math.PI * 52 * (c.n / c.N)).toFixed(1)} ${(2 * Math.PI * 52).toFixed(1)}`} />
                </svg>
                <div className="num">
                  <b>{c.n}/{c.N}</b>
                  <span>{Math.round((c.n / c.N) * 100)}%</span>
                </div>
              </div>
              <div className="hero-t">
                <b>{c.n === c.N ? `Bạn đã đi đủ ${c.N} ${h ? 'quận huyện' : 'tỉnh thành'}` : c.n === 0 ? 'Chưa mở khóa' : `Đã mở khóa ${c.n}`}</b>
                <span>{c.n === 0 ? (h ? 'Chọn một huyện trên bản đồ và tải ảnh check-in lên.' : 'Chọn một tỉnh trên bản đồ và tải ảnh check-in lên.') : `${Math.round((c.n / c.N) * 100)}% Việt Nam đã đi qua.`}</span>
              </div>
            </div>

            <h2>Theo vùng</h2>
            <div className="bars">
              {(Object.keys(REG) as Array<keyof typeof REG>).map((r) => {
                const p = c.per[r];
                return (
                  <div key={r} className="bar" style={{ '--c': `var(${REG[r].c})` } as React.CSSProperties}>
                    <span>{REG[r].n}</span>
                    <span>
                      {p.done}/{p.total}
                    </span>
                    <div className="track">
                      <i style={{ width: `${(p.total ? (p.done / p.total) * 100 : 0)}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>

            {h && (() => {
              const bp = distByProv(state);
              const cand = Object.entries(bp)
                .filter(([, x]) => x.done < x.total)
                .sort(
                  (a, b) =>
                    // More-done-first, then higher completion ratio, then larger total.
                    Number(b[1].done > 0) - Number(a[1].done > 0) ||
                    b[1].done / Math.max(b[1].total, 1) - a[1].done / Math.max(a[1].total, 1) ||
                    b[1].total - a[1].total,
                );
              if (!cand.length) return null;
              const [key, x] = cand[0];
              return (
                <div className="goal">
                  <span className="hint">Mục tiêu gần nhất: còn {x.left.length} huyện nữa ({x.done}/{x.total}).</span>
                  <div className="row">
                    <button type="button" className="btn sm" onClick={() => dispatch({ type: 'SET_LEVEL', level: 'huyen', provFocus: key })}>Xem tỉnh này trên bản đồ</button>
                  </div>
                </div>
              );
            })()}

            <h2>Huy hiệu</h2>
            <div className="badges">
              {badgeList.map((b) => (
                <div key={b.name} className={`badge${b.got ? ' got' : ''}`} title={b.hint}>
                  <span>{b.mark}</span>
                  <span>{b.name}</span>
                </div>
              ))}
            </div>

            {/* Data zone: export / wipe / privacy */}
            <div className="zone">
              <span className="hint">Ảnh và ghi chú chỉ mình bạn xem được. Bạn có thể tải về hoặc xóa bất cứ lúc nào.</span>
              {state.confirmWipe && (
                <div className="alert" role="alert">
                  Xóa toàn bộ check-in và ảnh? Không thể khôi phục.
                  <div className="row" style={{ marginTop: 8 }}>
                    <button type="button" className="btn sm danger" onClick={wipeAll}>Xóa thật</button>
                    <button type="button" className="btn sm" onClick={() => dispatch({ type: 'CONFIRM_WIPE', value: false })}>Hủy</button>
                  </div>
                </div>
              )}
              <div className="row">
                <button type="button" className="btn sm" onClick={exportPng}>Xuất bản đồ (PNG)</button>
                <button type="button" className="btn sm" disabled={!real} onClick={exportData}>Tải dữ liệu (JSON)</button>
                <button type="button" className="btn sm danger" disabled={!real} onClick={() => dispatch({ type: 'CONFIRM_WIPE', value: true })}>Xóa toàn bộ dữ liệu</button>
              </div>
            </div>
          </div>
        )}

        {/* Cities */}
        {showList && (
          <div className="sec">
            <div className="toolbar">
              <input
                className="search"
                type="search"
                placeholder="Tìm tỉnh, huyện…"
                aria-label="Tìm kiếm"
                value={state.filter.q}
                onChange={(e) => dispatch({ type: 'FILTER', key: 'q', value: e.target.value })}
              />
              <div className="chips" role="group" aria-label="Lọc theo vùng">
                <button type="button" className="chip" aria-pressed={state.filter.region === 'all'} onClick={() => dispatch({ type: 'FILTER', key: 'region', value: 'all' })}>
                  Tất cả
                </button>
                {(Object.keys(REG) as Array<keyof typeof REG>).map((r) => (
                  <button key={r} type="button" className="chip" aria-pressed={state.filter.region === r} style={{ '--c': `var(${REG[r].c})` } as React.CSSProperties} onClick={() => dispatch({ type: 'FILTER', key: 'region', value: r })}>
                    {REG[r].s}
                  </button>
                ))}
              </div>
              <select className="search" aria-label="Trạng thái" value={state.filter.status} onChange={(e) => dispatch({ type: 'FILTER', key: 'status', value: e.target.value })}>
                <option value="all">Tất cả trạng thái</option>
                <option value="done">Đã đi</option>
                <option value="todo">Chưa đi</option>
              </select>
              {h && state.dist && (
                <select className="search" aria-label="Tỉnh" value={state.filter.prov} onChange={(e) => dispatch({ type: 'FILTER', key: 'prov', value: e.target.value })}>
                  <option value="all">Tất cả các tỉnh</option>
                  {Object.keys(distByProv(state)).map((p) => (
                    <option key={p} value={p}>{state.provName[p] ?? p}</option>
                  ))}
                </select>
              )}
            </div>
            <ListView rows={cityRows} onSelect={(id) => dispatch({ type: 'SELECT', id })} />
          </div>
        )}

        {/* Timeline */}
        {showTime && <TimeView rows={timeRowsWithUrl} onSelect={(id) => dispatch({ type: 'SELECT', id })} />}
      </div>

      {state.err && (
        <div className="alert" role="alert">
          {state.err}
          <button type="button" style={{ marginLeft: 8 }} onClick={() => dispatch({ type: 'SET_ERR', err: '' })}>×</button>
        </div>
      )}

      <Toast key={toast} text={toast} />
    </div>
  );
}
