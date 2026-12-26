'use client';

// The interactive SVG map. Owns the viewBox (zoom + pan) state and renders provinces, islands and district
// overlays declaratively from the current mode/level, mirroring the prototype's buildMap()/paintMap().
// Ported geometry and class semantics verbatim: .prov/.done/.sel/.dim, .reg-<region> (sets --rc),
// .islframe/.islpath dashed island frames, .mk done-markers, .pout province outlines at district level.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Dispatch } from 'react';
import type { AppState, Action } from '../lib/app-state';
import type { BBox, DistUnit, EffectMap, EffectiveRecord, GeoData, Island, Province } from '../lib/types';
import { hLevel } from '../lib/map-data';
import MapControls from './map/MapControls';
import Legend from './map/Legend';
import Toast from './map/Toast';

interface ViewBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FocusRequest {
  id: string;
  nonce: number;
}

const defaultViewBox = (geo: GeoData): ViewBox => ({ x: geo.viewBox[0], y: geo.viewBox[1], w: geo.viewBox[2], h: geo.viewBox[3] });

function clamp(v: number, a: number, b: number): number {
  return Math.min(b, Math.max(a, v));
}

export default function MapView({
  state,
  dispatch,
  effective,
  toast,
  focusReq,
}: {
  state: AppState;
  dispatch: Dispatch<Action>;
  effective: EffectMap;
  toast?: { id: number; text: string } | null;
  focusReq?: FocusRequest | null;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const dragRef = useRef<{ startClientX: number; startClientY: number; startVb: ViewBox; moved: boolean } | null>(null);
  const suppressClickRef = useRef(false); // set on pointerup after a moved drag; consumed by the next click
  const pinchRef = useRef<{ dist: number; centerSvg: { x: number; y: number } } | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number; name: string; sub?: string } | null>(null);
  const [pulseId, setPulseId] = useState<string | null>(null);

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

  const fit = useCallback(() => setViewBox(defaultViewBox(state.geo)), [setViewBox, state.geo]);

  const zoomToBbox = useCallback(
    (bbox: BBox, padFactor = 1.6) => {
      const [minX, minY, maxX, maxY] = bbox;
      const bw = Math.max(maxX - minX, 24);
      const bh = Math.max(maxY - minY, 24);
      const aspect = base.w / base.h;
      let nw = bw * padFactor;
      let nh = bh * padFactor;
      if (nw / nh > aspect) nh = nw / aspect;
      else nw = nh * aspect;
      nw = clamp(nw, base.w / 14, base.w);
      nh = nw / aspect;
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;
      setViewBox(clampVb({ x: cx - nw / 2, y: cy - nh / 2, w: nw, h: nh }));
    },
    [base, clampVb, setViewBox],
  );

  // Pan & pulse when a unit is selected from outside the map (e.g. list / timeline / "Xem tỉnh X").
  useEffect(() => {
    if (!focusReq) return;
    const raf = requestAnimationFrame(() => {
      const target =
        units.find((u) => u.id === focusReq.id) ||
        islands.find((i) => i.id === focusReq.id) ||
        state.dist?.provs[focusReq.id];
      if (target && 'bbox' in target) {
        const [minX, minY, maxX, maxY] = target.bbox;
        const cx = (minX + maxX) / 2;
        const cy = (minY + maxY) / 2;
        setViewBox((prev) => {
          const inside = cx >= prev.x && cx <= prev.x + prev.w && cy >= prev.y && cy <= prev.y + prev.h;
          if (inside) return prev;
          return clampVb({ ...prev, x: cx - prev.w / 2, y: cy - prev.h / 2 });
        });
      }
      setPulseId(focusReq.id);
    });
    const t = window.setTimeout(() => setPulseId(null), 950);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(t);
    };
  }, [focusReq, units, islands, state.dist, clampVb, setViewBox]);

  // Zoom smoothly to the focused province when entering district mode for a province.
  const focusedProvBbox = isDistrict && state.provFocus ? state.dist?.provs[state.provFocus]?.bbox : undefined;
  useEffect(() => {
    if (!focusedProvBbox) return;
    const raf = requestAnimationFrame(() => zoomToBbox(focusedProvBbox, 1.55));
    return () => cancelAnimationFrame(raf);
  }, [focusedProvBbox, zoomToBbox]);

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
      suppressClickRef.current = false;
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.current.size === 1) {
        dragRef.current = { startClientX: e.clientX, startClientY: e.clientY, startVb: viewBox, moved: false };
        pinchRef.current = null;
      } else if (pointers.current.size === 2) {
        const [a, b] = [...pointers.current.values()];
        dragRef.current = null;
        pinchRef.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), centerSvg: toSvg((a.x + b.x) / 2, (a.y + b.y) / 2) };
        if (!svgRef.current?.hasPointerCapture?.(e.pointerId)) {
          svgRef.current?.setPointerCapture?.(e.pointerId);
        }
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
      if (Math.abs(dx) + Math.abs(dy) > 4) {
        if (!drag.moved) {
          drag.moved = true;
          // Capture only once a drag actually starts so plain clicks still target the province <path>.
          if (!svgRef.current?.hasPointerCapture?.(e.pointerId)) {
            svgRef.current?.setPointerCapture?.(e.pointerId);
          }
        }
      }
      if (!drag.moved) return;
      const rect = svgRef.current!.getBoundingClientRect();
      const k = drag.startVb.w / rect.width;
      setViewBox(clampVb({ ...drag.startVb, x: drag.startVb.x - dx * k, y: drag.startVb.y - dy * k }));
    },
    [clampVb, setViewBox, toSvg, zoomAt],
  );

  const endPointer = useCallback((e: React.PointerEvent<SVGSVGElement>) => {
    pointers.current.delete(e.pointerId);
    if (svgRef.current?.hasPointerCapture?.(e.pointerId)) {
      svgRef.current.releasePointerCapture(e.pointerId);
    }
    if (pointers.current.size < 2) pinchRef.current = null;
    if (pointers.current.size === 0) {
      // pointerup fires before click; hand the "was a drag" flag to onClickCapture.
      if (dragRef.current?.moved) suppressClickRef.current = true;
      dragRef.current = null;
    }
    if (e.pointerType === 'touch') setTip(null);
  }, []);

  const onClickCapture = useCallback((e: React.MouseEvent<SVGSVGElement>) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      e.stopPropagation();
    }
  }, []);

  const select = useCallback(
    (id: string) => {
      dispatch({ type: 'SELECT', id });
    },
    [dispatch],
  );

  const showTip = useCallback(
    (e: React.PointerEvent, unit: Province | DistUnit | Island) => {
      if (e.pointerType === 'touch') return;
      const rect = wrapRef.current?.getBoundingClientRect();
      if (!rect) return;
      const rawX = e.clientX - rect.left;
      const rawY = e.clientY - rect.top;
      const estW = Math.max(120, unit.name.length * 7.5 + 24);
      const estH = effective[unit.id] ? 46 : 32;
      const x = rawX + 12 + estW > rect.width - 8 ? Math.max(8, rawX - estW - 12) : rawX + 12;
      const y = rawY + 12 + estH > rect.height - 8 ? Math.max(8, rawY - estH - 12) : rawY + 12;
      setTip({
        x,
        y,
        name: unit.name,
        sub: effective[unit.id] ? 'Đã mở khóa' : undefined,
      });
    },
    [effective],
  );

  const onMapKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLElement>) => {
      if (e.key === 'Escape' && state.selected) {
        dispatch({ type: 'SELECT', id: null });
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        zoomAt(1.4, viewBox.x + viewBox.w / 2, viewBox.y + viewBox.h / 2);
      } else if (e.key === '-') {
        e.preventDefault();
        zoomAt(1 / 1.4, viewBox.x + viewBox.w / 2, viewBox.y + viewBox.h / 2);
      } else if (e.key === '0') {
        e.preventDefault();
        fit();
      }
    },
    [dispatch, fit, state.selected, viewBox, zoomAt],
  );

  const focusedProvName = isDistrict && state.provFocus ? (state.provName[state.provFocus] ?? state.provFocus) : null;
  const selectedUnit = useMemo(() => (state.selected ? units.find((u) => u.id === state.selected) ?? null : null), [state.selected, units]);
  const selectedDistProv =
    isDistrict && state.dist && selectedUnit && 'p' in selectedUnit ? selectedUnit.p : null;

  return (
    <section className="mapcol" onKeyDown={onMapKeyDown}>
      <div className="mapwrap" ref={wrapRef}>
        <a href="#side-panel" className="skip-map">Bỏ qua bản đồ</a>
        {state.map === '63' && (
          <div className="maptools">
            <div className="seg" role="group" aria-label="Cấp bản đồ">
              <button
                type="button"
                aria-pressed={!isDistrict}
                onClick={() => {
                  dispatch({ type: 'SET_LEVEL', level: 'tinh', provFocus: null });
                  fit();
                }}
              >
                Tỉnh
              </button>
              <button
                type="button"
                aria-pressed={isDistrict}
                disabled={!state.dist}
                onClick={() => dispatch({ type: 'SET_LEVEL', level: 'huyen', provFocus: state.provFocus })}
              >
                Huyện
              </button>
            </div>
            {focusedProvName && (
              <span id="provChip" className="chip">
                {focusedProvName}
                <button
                  type="button"
                  className="prov-chip-clear"
                  aria-label="Hiện tất cả các tỉnh"
                  onClick={() => {
                    dispatch({ type: 'SET_LEVEL', level: 'huyen', provFocus: null });
                    fit();
                  }}
                >
                  ×
                </button>
              </span>
            )}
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
          onWheel={wheelHandler}
          onClickCapture={onClickCapture}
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
            pulseId={pulseId}
            isDistrict={isDistrict}
            regionFocus={state.regionFocus}
            provFocus={isDistrict ? state.provFocus : null}
            onSelect={select}
            onTip={showTip}
            onTipHide={() => setTip(null)}
          />
          {isDistrict && state.dist && state.provFocus && state.dist.provs[state.provFocus] && (
            <path d={state.dist.provs[state.provFocus].path} className="pout foc" aria-hidden="true" />
          )}
          {isDistrict && state.dist && selectedDistProv && selectedDistProv !== state.provFocus && state.dist.provs[selectedDistProv] && (
            <path d={state.dist.provs[selectedDistProv].path} className="pout" aria-hidden="true" />
          )}
          {selectedUnit && (
            <path d={selectedUnit.path} className="pout-sel" aria-hidden="true" />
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
        {toast?.text && <Toast key={toast.id} text={toast.text} />}
      </div>
    </section>
  );
}

function unitClasses(
  unit: Province | DistUnit,
  eff: EffectiveRecord | undefined,
  selected: string | null,
  pulseId: string | null,
  dimmed: boolean,
): string {
  const cls = ['prov'];
  if ('region' in unit && unit.region) cls.push(`reg-${unit.region}`);
  if ('isDist' in unit && unit.isDist) cls.push('dist');
  if (eff) cls.push('done');
  if (selected === unit.id) cls.push('sel');
  if (pulseId === unit.id) cls.push('pulse');
  if (dimmed) cls.push('dim');
  return cls.join(' ');
}

function MapViewPaths({
  effective, units, islands, selected, pulseId, isDistrict, regionFocus, provFocus, onSelect, onTip, onTipHide,
}: {
  effective: EffectMap;
  units: Array<Province | DistUnit>;
  islands: Island[];
  selected: string | null;
  pulseId: string | null;
  isDistrict: boolean;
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
        // Keep district mode keyboard-navigable: only expose focused province's districts in Tab order.
        const tabIdx = isDistrict && (!provFocus || ('p' in u && u.p !== provFocus)) ? -1 : 0;
        return (
          <g key={u.id}>
            <path
              d={u.path}
              className={unitClasses(u, eff, selected, pulseId, dimmed)}
              data-id={u.id}
              tabIndex={tabIdx}
              role="button"
              aria-pressed={selected === u.id}
              aria-label={`${u.name}${eff ? ' — Đã mở khóa' : ''}`}
              onClick={() => onSelect(u.id)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(u.id); } }}
              onPointerEnter={(e) => onTip(e, u)}
              onPointerMove={(e) => onTip(e, u)}
              onPointerLeave={onTipHide}
            />
            {eff && !isDistrict && (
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
        const label = i.name.replace(/^Quần đảo\s+/i, '');
        return (
          <g
            key={i.id}
            className={['isl', eff && 'done', selected === i.id && 'sel', regionFocus != null && 'dim'].filter(Boolean).join(' ')}
            data-id={i.id}
            tabIndex={0}
            role="button"
            aria-pressed={selected === i.id}
            aria-label={`${i.name}${eff ? ' — Đã mở khóa' : ''}`}
            onClick={() => onSelect(i.id)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(i.id); } }}
            onPointerEnter={(e) => onTip(e, i)}
            onPointerMove={(e) => onTip(e, i)}
            onPointerLeave={onTipHide}
          >
            <rect x={minX - 5} y={minY - 5} width={maxX - minX + 10} height={maxY - minY + 10} rx={4} className="islframe" />
            <path d={i.path} className="islpath" />
            <text
              x={(minX + maxX) / 2}
              y={minY + 14}
              fontSize={13}
              textAnchor="middle"
              className="isltxt"
              aria-hidden="true"
            >
              {label}
            </text>
          </g>
        );
      })}
    </>
  );
}
