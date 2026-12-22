'use client';

// Top-level Tripmap app. Wires the reducer-based state (./app-state) to the local store and boots the map,
// mirroring the prototype's boot()/connect() while rendering declaratively via child components.

import React, { useEffect, useMemo, useReducer, useState } from 'react';
import { createInitialState, reducer } from '../lib/app-state';
import { makeStore, type StoreResource, type Snapshot } from '../lib/store';
import { loadGeoJson, loadDistJson } from './geo-loader';
import { effectiveRecords } from '../lib/map-data';
import type { CheckInRecord, EffectMap } from '../lib/types';
import MapView from './MapView';
import ControlPanel from './ControlPanel';

export default function TripMap({ store: storeProp }: { store?: StoreResource }) {
  // The store must be created once: a `= makeStore()` default would run on every
  // render, changing the boot effect's identity and re-running it forever.
  const [store] = useState<StoreResource>(() => storeProp ?? makeStore());
  const [state, dispatch] = useReducer(reducer, null, () => createInitialState(store));

  // Boot: load geometry for the current mode, connect the local store, subscribe to check-ins.
  // Re-runs on mode switch (63/34); the cleanup unsubscribes before a re-boot.
  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;

    void (async () => {
      const geo = await loadGeoJson(state.map).catch((e) => {
        console.error('tripmap loadGeo failed', e);
        return null;
      });
      if (cancelled || !geo) return;
      dispatch({ type: 'LOAD_GEO', map: state.map, geo });

      const me = await store.user();
      if (cancelled) return;
      // Local backend has no auth: run in live mode so uploads persist to localStorage.
      // Guest/demo is the demo flag only; demoData is read-only while it is on.
      dispatch({
        type: 'CONNECT_MODE',
        mode: 'live',
        me,
        uid: me.id,
        db: store.db(),
        assets: store.assets(),
        downloads: store.downloads(),
      });

      // Subscribe to stored check-ins (onSnapshot) on the root collection. The local mock is single-account,
      // so all check-in keys + _consent live directly under it. Coordinates are never persisted by the store.
      unsubscribe = store.db().onSnapshot(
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
  }, [state.map, store]);

  // Single source of truth for derivation: both MapView and ControlPanel read this.
  const effective: EffectMap = useMemo(
    () => (state.geo ? effectiveRecords(state) : {}),
    [state],
  );

  if (!state.geo) {
    return (
      <div className="mapwrap">
        <p className="empty" role="status">Đang tải bản đồ…</p>
      </div>
    );
  }

  return (
    <div className="stage">
      <MapView state={state} dispatch={dispatch} effective={effective} />
      <ControlPanel state={state} dispatch={dispatch} />
    </div>
  );
}
