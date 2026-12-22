'use client';

// Cities tab: searchable, filterable list of every province/district and island. Presentational — takes the
// already-filtered rows ControlPanel built from app state, so this view has no derivation to keep in sync.

import React from 'react';
import { REG } from '../../lib/constants';
import type { Region } from '../../lib/types';

/** One row of the cities list, pre-built by ControlPanel from curUnits()/islands + effectiveRecords(). */
export interface ListItem {
  id: string; // unit id (province slug, `d-<id>` district, or island id)
  name: string; // display name
  sub?: string; // district's owning province (sub-label), else omitted
  region?: Region; // for the colour dot; islands have none
  doneAt?: string; // ISO when unlocked, else omitted
}

const fmtDate = (iso: string): string => {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

export default function ListView({ rows, onSelect }: { rows: ListItem[]; onSelect: (id: string) => void }) {
  if (!rows.length) {
    return <div className="empty">Không có mục nào khớp.</div>;
  }
  return (
    <ul className="list">
      {rows.map((it) => (
        <li key={it.id}>
          <button type="button" onClick={() => onSelect(it.id)}>
            <span
              className={`dot${it.region ? '' : ' dot-none'}`}
              style={{ '--c': it.region ? `var(${REG[it.region].c})` : undefined } as React.CSSProperties}
            />
            <span className="nm">
              {it.name}
              {it.sub && <small>{it.sub}</small>}
            </span>
            <span className={`st${it.doneAt ? ' ok' : ''}`}>
              {it.doneAt ? fmtDate(it.doneAt) : it.region === undefined ? 'Điểm đặc biệt' : 'Chưa đi'}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
