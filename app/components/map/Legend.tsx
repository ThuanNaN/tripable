'use client';

// Region legend chips, mirroring the prototype's renderLegend() — click a region to dim everything else.

import { REG } from '../../lib/constants';
import type { Region } from '../../lib/types';

export default function Legend({ regionFocus, onChange }: { regionFocus: Region | null; onChange: (r: Region | null) => void }) {
  const chips = Object.keys(REG).map((key) => key as Region);
  return (
    <div className="legend" role="group" aria-label="Chú giải vùng">
      {chips.map((region) => (
        <button
          key={region}
          type="button"
          className="chip"
          aria-pressed={regionFocus === region}
          style={{ '--c': `var(${REG[region].c})` } as React.CSSProperties}
          onClick={() => onChange(regionFocus === region ? null : region)}
        >
          <i aria-hidden="true" />
          {REG[region].s}
        </button>
      ))}
    </div>
  );
}
