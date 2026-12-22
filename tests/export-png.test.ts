import { describe, it, expect } from 'vitest';
import { buildExportSvg } from '../app/lib/export-png';
import { EXPORT_PAL } from '../app/lib/constants';

const baseState = {
  map: '63' as const,
  level: 'tinh' as const,
  base: { x: -6, y: 22, w: 884, h: 1014 },
  provinces: [
    { id: 'ha-noi', region: 'tdmnpb', path: 'M0,0L10,0L10,10L0,10Z' },
    { id: 'da-nang', region: 'btb', path: 'M20,20L30,20L30,30L20,30Z' },
  ],
  islands: [{ id: 'hoang-sa', bbox: [40, 40, 50, 50] as [number, number, number, number], path: 'M41,41L49,49Z' }],
  counts: { n: 1, N: 2, per: {} as Record<string, { done: number; total: number }> },
  effective: { 'ha-noi': {} } as Record<string, unknown>,
};

describe('buildExportSvg', () => {
  it('colors done provinces by region and leaves undone ones in land grey', () => {
    const svg = buildExportSvg(baseState);
    expect(svg).toContain(`fill="${EXPORT_PAL.tdmnpb}"`);
    expect(svg).toContain('fill="#e3e9ee"');
  });

  it('draws district outlines only at district level', () => {
    const withDist = { ...baseState, dist: { units: [{ path: 'M1,1L9,9Z' }] as never[] } };
    expect(buildExportSvg(withDist)).not.toContain('stroke="#8796a3"');
    expect(buildExportSvg({ ...withDist, level: 'huyen' as const })).toContain('stroke="#8796a3"');
  });

  it('always draws island frames and paths', () => {
    const svg = buildExportSvg(baseState);
    expect(svg).toContain('stroke-dasharray="5 4"');
    expect(svg).toContain('M41,41L49,49Z');
  });
});
