'use client';

// The interactive SVG map. Owns the viewBox (zoom + pan) state and renders provinces, islands and district
// overlays declaratively from the current mode/level, mirroring the prototype's buildMap()/paintMap().
// Ported geometry and class semantics verbatim: .prov/.done/.sel/.dim, .reg-<region> (sets --rc),
// .islframe/.islpath dashed island frames, .mk done-markers, .pout province outlines at district level.

import React, { useCallback, useMemo, useRef, useState } from 'react';
import type { Dispatch } from 'react';
import type { AppState, Action } from '../lib/app-state';
import type { DistUnit, EffectMap, EffectiveRecord, GeoData, Island, Province } from '../lib/types';
import { hLevel } from '../lib/map-data';
import MapControls from './map/MapControls';
import Legend from './map/Legend';

interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

const defaultViewBox = (geo: GeoData): ViewBox => ({ x: geo.viewBox[0], y: geo.viewBox[1], w: geo.viewBox[2], h: geo.viewBox[3] });

function clamp(v: number, a: number, b: number): number {
  return Math.min(b, Math.max(a, v));
}

export default function MapView({ state, dispatch, effective }: { state: AppState; dispatch: Dispatch<Action>; effective: EffectMap }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const dragRef = useRef<{ startClientX: number; startClientY: number; startVb: ViewBox; moved: boolean } | null>(null);
  const suppressClickRef = useRef(false); // set on pointerup after a moved drag; consumed by the next click
  const pinchRef = useRef<{ dist: number; centerSvg: { x: number; y: number } } | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number; name: string; sub?: string } | null>(null);

  // Derived-state viewBox reset: re-key the stored viewBox on geometry identity instead of
  // calling setState from an effect (avoids cascading renders on mode switch).
  const [vbState, setVbState] = useState<{ geo: GeoData; vb: ViewBox }>(() => ({ geo: state.geo, vb: defaultViewBox(state.geo) }));
  const viewBox = vbState.geo === state.geo ? vbState.vb : defaultViewBox(state.geo);
  const setViewBox = useCallback(
    (updater: ViewBox | ((prev: ViewBox) => ViewBox)) => {
      setVbState((s) => {
        const base = s.geo === state.geo ? s.vb : defaultViewBox(state.geo);
        return { geo: state.geo, vb: typeof updater === 'function' ? updater(base) : updater };
      });
    },
    [state.geo],
  );

  const base = useMemo(() => defaultViewBox(state.geo), [state.geo]);
  const isDistrict = hLevel(state);
  const units = useMemo<Array<Province | DistUnit>>(
    () => (isDistrict && state.dist ? state.dist.units : state.geo.provinces),
    [isDistrict, state.dist, state.geo],
  );
  const islands = useMemo(() => state.geo.islands, [state.geo]);

  const clampVb = useCallback(
    (v: ViewBox): ViewBox => ({
      x: clamp(v.x, base.x, base.x + base.w - v.w),
      y: clamp(v.y, base.y, base.y + base.h - v.h),
      w: v.w,
      h: v.h,
    }),
    [base],
  );

  const zoomAt = useCallback(
    (factor: number, px: number, py: number) => {
      setViewBox((prev) => {
        const clamped = clampVb(prev);
        const nw = clamp(clamped.w / factor, base.w / 14, base.w);
        const k = nw / clamped.w;
        return clampVb({ x: px - (px - clamped.x) * k, y: py - (py - clamped.y) * k, w: nw, h: nw * (base.h / base.w) });
      });
    },
    [base, clampVb, setViewBox],
  );

  const toSvg = useCallback((clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: clientX, y: clientY };
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: clientX, y: clientY };
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const m = pt.matrixTransform(ctm.inverse());
    return { x: m.x, y: m.y };
  }, []);

  const wheelHandler = useCallback(
    (e: React.WheelEvent<SVGSVGElement>) => {
      e.preventDefault();
      const pt = toSvg(e.clientX, e.clientY);
      zoomAt(Math.exp(-e.deltaY * 0.0016), pt.x, pt.y);
    },
    [toSvg, zoomAt],
  );

  const onPointerDown = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      svgRef.current?.setPointerCapture(e.pointerId);
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.current.size === 1) {
        dragRef.current = { startClientX: e.clientX, startClientY: e.clientY, startVb: viewBox, moved: false };
        pinchRef.current = null;
      } else if (pointers.current.size === 2) {
        const [a, b] = [...pointers.current.values()];
        dragRef.current = null;
        pinchRef.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), centerSvg: toSvg((a.x + b.x) / 2, (a.y + b.y) / 2) };
      }
    },
    [viewBox, toSvg],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (!pointers.current.has(e.pointerId)) return;
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinchRef.current && pointers.current.size === 2) {
        const [a, b] = [...pointers.current.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        const center = toSvg((a.x + b.x) / 2, (a.y + b.y) / 2);
        if (pinchRef.current.dist > 0 && dist > 0) zoomAt(dist / pinchRef.current.dist, center.x, center.y);
        pinchRef.current = { dist, centerSvg: center };
        return;
      }
      const drag = dragRef.current;
      if (!drag) return;
      const dx = e.clientX - drag.startClientX;
      const dy = e.clientY - drag.startClientY;
      if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
      const rect = svgRef.current!.getBoundingClientRect();
      const k = drag.startVb.w / rect.width;
      setViewBox(clampVb({ ...drag.startVb, x: drag.startVb.x - dx * k, y: drag.startVb.y - dy * k }));
    },
    [clampVb, setViewBox, toSvg, zoomAt],
  );

  const endPointer = useCallback((e: React.PointerEvent<SVGSVGElement>) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinchRef.current = null;
    if (pointers.current.size === 0) {
      // pointerup fires before the click event, so hand the "was a drag" flag to
      // the click handler via a ref that survives clearing dragRef.
      if (dragRef.current?.moved) suppressClickRef.current = true;
      dragRef.current = null;
    }
  }, []);

  const select = useCallback(
    (id: string) => {
      if (suppressClickRef.current) {
        suppressClickRef.current = false;
        return; // a drag, not a tap
      }
      dispatch({ type: 'SELECT', id });
    },
    [dispatch],
  );

  const showTip = useCallback(
    (e: React.PointerEvent, unit: Province | DistUnit | Island) => {
      const rect = wrapRef.current?.getBoundingClientRect();
      if (!rect) return;
      setTip({
        x: e.clientX - rect.left + 12,
        y: e.clientY - rect.top + 12,
        name: unit.name,
        sub: effective[unit.id] ? 'Đã mở khóa' : undefined,
      });
    },
    [effective],
  );

  const fit = useCallback(() => setViewBox(defaultViewBox(state.geo)), [setViewBox, state.geo]);

  return (
    <section className="mapcol">
      <div className="mapwrap" ref={wrapRef}>
        {state.map === '63' && (
          <div className="maptools">
            <div className="seg" role="group" aria-label="Cấp bản đồ">
              <button type="button" aria-pressed={!isDistrict} onClick={() => dispatch({ type: 'SET_LEVEL', level: 'tinh', provFocus: null })}>Tỉnh</button>
              <button type="button" aria-pressed={isDistrict} disabled={!state.dist} onClick={() => dispatch({ type: 'SET_LEVEL', level: 'huyen', provFocus: state.provFocus })}>Huyện</button>
            </div>
          </div>
        )}
        <svg
          ref={svgRef}
          id="map"
          viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`}
          role="group"
          aria-label="Bản đồ Việt Nam"
          preserveAspectRatio="xMidYMid meet"
          className="map-svg"
          tabIndex={0}
          onWheel={wheelHandler}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endPointer}
          onPointerCancel={endPointer}
          onPointerLeave={() => setTip(null)}
        >
          <MapViewPaths
            effective={effective}
            units={units}
            islands={islands}
            selected={state.selected}
            regionFocus={state.regionFocus}
            provFocus={isDistrict ? state.provFocus : null}
            onSelect={select}
            onTip={showTip}
            onTipHide={() => setTip(null)}
          />
          {isDistrict && state.dist && state.provFocus && state.dist.provs[state.provFocus] && (
            <path d={state.dist.provs[state.provFocus].path} className="pout foc" aria-hidden="true" />
          )}
        </svg>
        <MapControls zoomAt={zoomAt} center={{ x: viewBox.x + viewBox.w / 2, y: viewBox.y + viewBox.h / 2 }} onFit={fit} />
        <Legend regionFocus={state.regionFocus} onChange={(r) => dispatch({ type: 'REGION_FOCUS', region: r })} />
        {tip && (
          <div className="tip" style={{ left: tip.x, top: tip.y }} aria-hidden="true">
            {tip.name}
            {tip.sub && <small>{tip.sub}</small>}
          </div>
        )}
      </div>
    </section>
  );
}

function unitClasses(unit: Province | DistUnit, eff: EffectiveRecord | undefined, selected: string | null, dimmed: boolean): string {
  const cls = ['prov'];
  if ('region' in unit && unit.region) cls.push(`reg-${unit.region}`);
  if ('isDist' in unit && unit.isDist) cls.push('dist');
  if (eff) cls.push('done');
  if (selected === unit.id) cls.push('sel');
  if (dimmed) cls.push('dim');
  return cls.join(' ');
}

function MapViewPaths({
  effective, units, islands, selected, regionFocus, provFocus, onSelect, onTip, onTipHide,
}: {
  effective: EffectMap;
  units: Array<Province | DistUnit>;
  islands: Island[];
  selected: string | null;
  regionFocus: AppState['regionFocus'];
  provFocus: string | null;
  onSelect: (id: string) => void;
  onTip: (e: React.PointerEvent, unit: Province | DistUnit | Island) => void;
  onTipHide: () => void;
}) {
  return (
    <>
      {units.map((u) => {
        const eff = effective[u.id];
        const dimmed =
          (regionFocus != null && ('region' in u ? u.region !== regionFocus : true)) ||
          (provFocus != null && ('p' in u ? u.p !== provFocus : false));
        return (
          <g key={u.id}>
            <path
              d={u.path}
              className={unitClasses(u, eff, selected, dimmed)}
              data-id={u.id}
              tabIndex={0}
              role="button"
              aria-label={u.name}
              onClick={() => onSelect(u.id)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(u.id); } }}
              onPointerEnter={(e) => onTip(e, u)}
              onPointerMove={(e) => onTip(e, u)}
              onPointerLeave={onTipHide}
            />
            {eff && (
              <g className="mk" aria-hidden="true" transform={`translate(${u.cx} ${u.cy - 6})`}>
                <circle r={6.5} />
                <path d="M-3,0.2 L-1,2.4 L3.2,-2.2" />
              </g>
            )}
          </g>
        );
      })}
      {islands.map((i) => {
        const eff = effective[i.id];
        const [minX, minY, maxX, maxY] = i.bbox;
        return (
          <g
            key={i.id}
            className={['isl', eff && 'done', selected === i.id && 'sel', regionFocus != null && 'dim'].filter(Boolean).join(' ')}
            data-id={i.id}
            tabIndex={0}
            role="button"
            aria-label={i.name}
            onClick={() => onSelect(i.id)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(i.id); } }}
            onPointerEnter={(e) => onTip(e, i)}
            onPointerMove={(e) => onTip(e, i)}
            onPointerLeave={onTipHide}
          >
            <rect x={minX - 5} y={minY - 5} width={maxX - minX + 10} height={maxY - minY + 10} rx={4} className="islframe" />
            <path d={i.path} className="islpath" />
          </g>
        );
      })}
    </>
  );
}
