// Map-image PNG export, ported from tripable-raw/web/index.html (`exportPng`).
// Renders the current map state to an SVG canvas, composites it over a poster background with progress
// stats, and returns a Blob for download. This runs in the browser only (needs canvas + document.fonts).

import { EXPORT_PAL, REG } from './constants';
import type { DistUnit } from './types';

interface ExportState {
  map: '63' | '34';
  level: 'tinh' | 'huyen';
  base: { x: number; y: number; w: number; h: number }; // viewBox origin + size
  provinces: Array<{ id: string; region: string; path: string }>;
  islands: Array<{ id: string; bbox: [number, number, number, number]; path: string }>;
  dist?: { units: DistUnit[] };
  counts: { n: number; N: number; per: Record<string, { done: number; total: number }> };
  /** Effective records — presence of an id means that unit is done and gets its region color. */
  effective: Record<string, unknown>;
}

const LAND = '#e3e9ee';
const LINE = '#ffffff';

/** Build the map-only SVG string (pure, testable — the poster compositing lives in exportMapPng). */
export function buildExportSvg(S: ExportState): string {
  const lv = S.level === 'huyen';
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${S.base.x} ${S.base.y} ${S.base.w} ${S.base.h}" width="${Math.round((1150 * S.base.w) / S.base.h) * 2}" height="${1150 * 2}">`;
  for (const p of S.provinces) {
    const fill = S.effective[p.id] ? (EXPORT_PAL[p.region as keyof typeof EXPORT_PAL] ?? LAND) : LAND;
    s += `<path d="${p.path}" fill="${fill}" stroke="${LINE}" stroke-width="${lv ? 0.35 : 0.8}" stroke-linejoin="round" fill-rule="evenodd" />`;
  }
  if (lv && S.dist) {
    for (const pp of S.dist.units) s += `<path d="${pp.path}" fill="none" stroke="#8796a3" stroke-width="0.9" stroke-linejoin="round" fill-rule="evenodd" />`;
  }
  for (const i of S.islands) {
    const col = S.effective[i.id] ? '#d6402a' : '#98a7b3';
    s += `<rect x="${(i.bbox[0] - 5).toFixed(1)}" y="${(i.bbox[1] - 5).toFixed(1)}" width="${((i.bbox[2] - i.bbox[0]) + 10).toFixed(1)}" height="${((i.bbox[3] - i.bbox[1]) + 10).toFixed(1)}" rx="4" fill="none" stroke="#98a7b3" stroke-width="1" stroke-dasharray="5 4" />`;
    s += `<path d="${i.path}" fill="${col}" stroke="${col}" stroke-width="1.4" fill-rule="evenodd" />`;
  }
  s += '</svg>';
  return s;
}

/** Render the map + progress poster to a PNG Blob. */
export async function exportMapPng(S: ExportState): Promise<Blob> {
  const W = 1080;
  const H = 1350;
  const mapH = 1150;
  const mapW = Math.round((mapH * S.base.w) / S.base.h);
  const mx = Math.round((W - mapW) / 2);
  const my = 170;
  const lv = S.level === 'huyen';

  const url = URL.createObjectURL(new Blob([buildExportSvg(S)], { type: 'image/svg+xml' }));
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    try { await document.fonts.load('800 40px "Be Vietnam Pro"'); } catch {}

    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const g = cv.getContext('2d')!;
    g.fillStyle = '#eef2f5';
    g.fillRect(0, 0, W, H);
    g.drawImage(img, mx, my, mapW, mapH);

    const F = '"Be Vietnam Pro",system-ui,sans-serif';
    g.textAlign = 'left';
    g.fillStyle = '#d6402a';
    g.font = `800 30px ${F}`;
    g.fillText('Tripmap', 56, 86);
    g.fillStyle = '#14202b';
    g.font = `700 44px ${F}`;
    g.fillText(`Hành trình ${S.counts.N}${lv ? ' quận huyện' : ' tỉnh thành'}`, 56, 140);

    const bx = Math.round(mx + mapW * 0.58);
    g.fillStyle = '#14202b';
    g.font = `800 150px ${F}`;
    g.fillText(`${S.counts.n}/${S.counts.N}`, bx, 300);
    g.fillStyle = '#5b6977';
    g.font = `600 30px ${F}`;
    g.fillText(`${Math.round((S.counts.n / S.counts.N) * 100)}% Việt Nam đã đi qua`, bx, 350);

    let y = 392;
    for (const [r, pal] of Object.entries(EXPORT_PAL)) {
      const p = S.counts.per[r] ?? { done: 0, total: 0 };
      g.fillStyle = '#14202b';
      g.font = `600 20px ${F}`;
      g.fillText(REG[r as keyof typeof REG]?.s ?? r, bx, y);
      g.textAlign = 'right';
      g.fillText(`${p.done}/${p.total}`, W - 60, y);
      g.textAlign = 'left';
      g.fillStyle = '#d8e0e6';
      g.fillRect(bx, y + 9, W - 60 - bx, 8);
      g.fillStyle = pal;
      g.fillRect(bx, y + 9, ((W - 60 - bx) * p.done) / p.total, 8);
      y += 46;
    }
    g.fillStyle = '#5b6977';
    g.font = `500 22px ${F}`;
    g.textAlign = 'right';
    g.fillText(new Date().toLocaleDateString('vi-VN'), W - 56, H - 52);
    g.textAlign = 'left';

    return await new Promise<Blob>((res) => cv.toBlob((b) => res(b!), 'image/png'));
  } finally {
    URL.revokeObjectURL(url);
  }
}
