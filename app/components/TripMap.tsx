'use client';

// Top-level Tripmap app. Wires the reducer-based state (./app-state) to the local store and boots the map,
// rendering the full-width navbar (with privacy/legal links folded in to save space) and two-column stage.

import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { createInitialState, reducer } from '../lib/app-state';
import { makeStore, type StoreResource, type Snapshot } from '../lib/store';
import { fetchSessionUser, makeApiStore, type AuthUser } from '../lib/api-store';
import { loadGeoJson, loadDistJson } from './geo-loader';
import { effectiveRecords, hLevel } from '../lib/map-data';
import type { CheckInRecord, EffectMap } from '../lib/types';
import MapView, { type FocusRequest } from './MapView';
import ControlPanel from './ControlPanel';
import DocOverlay, { type DocKind } from './DocOverlay';
import AuthOverlay from './AuthOverlay';
import { Icon } from './ui/icons';

const THEME_KEY = 'tripmap-theme';

export default function TripMap({ store: storeProp }: { store?: StoreResource }) {
  // The store must be created once: a `= makeStore()` default would run on every
  // render, changing the boot effect's identity and re-running it forever.
  const [fallbackStore] = useState<StoreResource>(() => storeProp ?? makeStore());
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(Boolean(storeProp));
  const [showAuth, setShowAuth] = useState(false);
  const [activeStore, setActiveStore] = useState<StoreResource>(fallbackStore);
  const [state, dispatch] = useReducer(reducer, null, () => createInitialState(fallbackStore));
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const [focusReq, setFocusReq] = useState<FocusRequest | null>(null);
  const [doc, setDoc] = useState<DocKind | null>(null);
  const [showLegalMenu, setShowLegalMenu] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark' | null>(null);
  const toastSeq = useRef(0);
  const focusSeq = useRef(0);
  const legalMenuRef = useRef<HTMLDivElement>(null);

  // Close the compact privacy/legal popover on outside click or Escape.
  useEffect(() => {
    if (!showLegalMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      if (legalMenuRef.current && !legalMenuRef.current.contains(e.target as Node)) {
        setShowLegalMenu(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowLegalMenu(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [showLegalMenu]);

  // Sync saved theme preference (or OS color scheme for accurate toggle icon) on mount.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'light' || saved === 'dark') {
        document.documentElement.dataset.theme = saved;
        const raf = requestAnimationFrame(() => setTheme(saved));
        return () => cancelAnimationFrame(raf);
      }
      const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
      const raf = requestAnimationFrame(() => setTheme(prefersDark ? 'dark' : 'light'));
      return () => cancelAnimationFrame(raf);
    } catch {}
  }, []);

  const toggleTheme = useCallback(() => {
    const prefersDark = typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    const current = theme ?? (prefersDark ? 'dark' : 'light');
    const next = current === 'dark' ? 'light' : 'dark';
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem(THEME_KEY, next); } catch {}
  }, [theme]);

  const onToast = useCallback((text: string) => {
    toastSeq.current += 1;
    setToast({ id: toastSeq.current, text });
  }, []);

  const onFocusUnit = useCallback((id: string) => {
    focusSeq.current += 1;
    setFocusReq({ id, nonce: focusSeq.current });
  }, []);

  // Check server session once on mount (skipped if a custom store prop was injected, e.g. in tests).
  useEffect(() => {
    if (storeProp) return;
    let cancelled = false;
    void fetchSessionUser().then((user) => {
      if (cancelled) return;
      if (user) {
        setAuthUser(user);
        setActiveStore(makeApiStore(user));
      }
      setAuthChecked(true);
    });
    return () => {
      cancelled = true;
    };
  }, [storeProp]);

  const handleAuthSuccess = useCallback((user: AuthUser) => {
    setShowAuth(false);
    setAuthUser(user);
    setActiveStore(makeApiStore(user));
    dispatch({ type: 'SELECT', id: null });
    onToast(`Xin chào, ${user.name}!`);
  }, [onToast]);

  const handleLogout = useCallback(async () => {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setAuthUser(null);
    setActiveStore(fallbackStore);
    dispatch({ type: 'SELECT', id: null });
    onToast('Đã đăng xuất');
  }, [fallbackStore, onToast]);

  // Boot: load geometry for the current mode, connect the active store (Postgres API when signed in,
  // localStorage fallback when signed out), and subscribe to check-ins.
  useEffect(() => {
    if (!authChecked) return;
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;

    void (async () => {
      const geo = await loadGeoJson(state.map).catch((e) => {
        console.error('tripmap loadGeo failed', e);
        return null;
      });
      if (cancelled || !geo) return;
      dispatch({ type: 'LOAD_GEO', map: state.map, geo });

      const me = await activeStore.user();
      if (cancelled) return;
      dispatch({
        type: 'CONNECT_MODE',
        mode: 'live',
        me,
        uid: me.id,
        db: activeStore.db(),
        assets: activeStore.assets(),
        downloads: activeStore.downloads(),
      });

      unsubscribe = activeStore.db().onSnapshot(
        (snap: Snapshot) => {
          if (cancelled) return;
          const checkins: Record<string, CheckInRecord> = {};
          let consent: { v: string; at: string } | null = null;
          for (const doc of snap.docs) {
            const v = doc.data();
            if (!v) continue;
            if (doc.id === '_consent') consent = v as unknown as { v: string; at: string };
            else checkins[doc.id] = v as unknown as CheckInRecord;
          }
          dispatch({ type: 'SUBSCRIBE', checkins, consent });
        },
        (err) => console.error('tripmap subscribe failed', err),
      );

      // District geometry is 63-mode only; enrich it with province region/name at load time.
      if (state.map === '63') {
        const loaded = await loadDistJson(geo).catch((e) => {
          console.error('tripmap loadDist failed', e);
          return null;
        });
        if (!cancelled && loaded) dispatch({ type: 'LOAD_DIST', dist: loaded.dist, provName: loaded.provName });
      }
    })();

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [state.map, activeStore, authChecked]);

  // Single source of truth for derivation: both MapView and ControlPanel read this.
  const effective: EffectMap = useMemo(
    () => (state.geo ? effectiveRecords(state) : {}),
    [state],
  );

  const isDistrict = state.geo ? hLevel(state) : false;

  const openDoc = useCallback((kind: DocKind) => {
    setShowLegalMenu(false);
    setDoc(kind);
  }, []);

  const header = (
    <header className="top">
      <div className="brand">
        <Icon name="logo" className="logo" />
        <b>Tripmap</b>
        <small>
          {isDistrict ? '63 tỉnh · Cấp huyện' : `${state.map === '63' ? '63 tỉnh thành' : '34 tỉnh thành'}`}
        </small>
      </div>
      <nav className="nav-legal" aria-label="Quyền riêng tư và điều khoản">
        <span
          className="nav-legal-note"
          title="Tọa độ GPS chỉ đọc trên trình duyệt để kiểm tra và không bao giờ được lưu."
        >
          <Icon name="shield" />
          <span>GPS không lưu tọa độ</span>
        </span>
        <span className="nav-legal-sep" aria-hidden="true">·</span>
        <button type="button" className="nav-legal-link" onClick={() => openDoc('privacy')}>
          Chính sách quyền riêng tư
        </button>
        <button type="button" className="nav-legal-link" onClick={() => openDoc('terms')}>
          Điều khoản sử dụng
        </button>
      </nav>
      <div className="top-actions">
        <button
          type="button"
          className="btn sm"
          aria-pressed={state.demo}
          onClick={() => dispatch({ type: 'TOGGLE_DEMO', demo: !state.demo })}
        >
          {state.demo ? 'Đang xem mẫu' : 'Dữ liệu mẫu'}
        </button>
        <div className="seg" role="group" aria-label="Chế độ bản đồ">
          {(['63', '34'] as const).map((m) => (
            <button key={m} type="button" aria-pressed={state.map === m} onClick={() => dispatch({ type: 'SET_MAP', map: m })}>
              {m} tỉnh
            </button>
          ))}
        </div>
        <div className="nav-legal-menu" ref={legalMenuRef}>
          <button
            type="button"
            className="btn icon-btn"
            aria-label="Quyền riêng tư và điều khoản"
            aria-expanded={showLegalMenu}
            aria-haspopup="menu"
            title="Quyền riêng tư & điều khoản"
            onClick={() => setShowLegalMenu((v) => !v)}
          >
            <Icon name="shield" />
          </button>
          {showLegalMenu && (
            <div className="nav-legal-pop" role="menu">
              <p>
                <Icon name="shield" />
                <span>Tọa độ GPS chỉ đọc trên trình duyệt để kiểm tra và không bao giờ được lưu.</span>
              </p>
              <div className="nav-legal-pop-links">
                <button type="button" role="menuitem" onClick={() => openDoc('privacy')}>
                  Chính sách quyền riêng tư
                </button>
                <button type="button" role="menuitem" onClick={() => openDoc('terms')}>
                  Điều khoản sử dụng
                </button>
              </div>
            </div>
          )}
        </div>
        <button
          type="button"
          className="btn icon-btn"
          aria-label={theme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
          title={theme === 'dark' ? 'Giao diện sáng' : 'Giao diện tối'}
          onClick={toggleTheme}
        >
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
        </button>
        {authUser ? (
          <div className="me">
            <span title={authUser.email}>{authUser.name}</span>
            <button type="button" className="btn sm" onClick={handleLogout}>Đăng xuất</button>
          </div>
        ) : (
          <button type="button" className="btn sm primary" onClick={() => setShowAuth(true)}>Đăng nhập</button>
        )}
      </div>
    </header>
  );

  if (!state.geo) {
    return (
      <>
        {header}
        <div className="stage">
          <div className="mapwrap mapwrap-loading">
            <p className="empty" role="status">Đang tải bản đồ…</p>
          </div>
          <aside className="side side-loading" aria-hidden="true">
            <div className="skel lg" />
            <div className="skel" />
            <div className="skel sm" />
            <div className="skel" />
          </aside>
        </div>
        {doc && <DocOverlay kind={doc} onClose={() => setDoc(null)} />}
        {showAuth && <AuthOverlay onSuccess={handleAuthSuccess} onClose={() => setShowAuth(false)} />}
      </>
    );
  }

  return (
    <>
      {header}
      <div className="stage">
        <MapView state={state} dispatch={dispatch} effective={effective} toast={toast} focusReq={focusReq} />
        <ControlPanel state={state} dispatch={dispatch} onToast={onToast} onFocusUnit={onFocusUnit} />
      </div>
      {doc && <DocOverlay kind={doc} onClose={() => setDoc(null)} />}
      {showAuth && <AuthOverlay onSuccess={handleAuthSuccess} onClose={() => setShowAuth(false)} />}
    </>
  );
}
