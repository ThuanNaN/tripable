'use client';

// Timeline tab: most-recent check-ins first, with the photo (when present) beside name + date. Presentational —
// takes pre-built rows from ControlPanel so it never touches app state or fetches assets itself.

import React from 'react';
import { Icon } from '../ui/icons';

/** A single timeline row, pre-built by ControlPanel with the asset data URL already resolved for display. */
export interface TimelineItem {
  id: string;
  name: string; // province / district / island name
  sub?: string; // owning province for a district
  date: string; // ISO checkedAt/takenAt, formatted by ControlPanel
  rating: number; // 0–5, shown only when > 0
  note?: string;
  assetUrl?: string; // data URL or object URL for the photo; omit to show the placeholder glyph
}

const fmtDate = (iso: string): string => {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

export default function TimeView({
  rows,
  totalCount,
  onShowMore,
  onSelect,
}: {
  rows: TimelineItem[];
  totalCount?: number;
  onShowMore?: () => void;
  onSelect: (id: string) => void;
}) {
  if (!rows.length) {
    return (
      <div className="empty">
        <span>Mỗi lần check-in sẽ xuất hiện ở đây cùng ảnh của bạn.</span>
      </div>
    );
  }
  const hasMore = totalCount != null && totalCount > rows.length;
  return (
    <div className="tl">
      {rows.map((it) => (
        <button key={it.id} type="button" onClick={() => onSelect(it.id)}>
          {it.assetUrl ? (
            <img src={it.assetUrl} alt="" loading="lazy" />
          ) : (
            <span className="ph">
              <Icon name="image" />
            </span>
          )}
          <span className="tl-body">
            <b>{it.name}</b>
            <span>
              {it.sub && `${it.sub}  ·  `}
              {fmtDate(it.date)}
              {it.rating ? `  ·  ${it.rating}/5 sao` : ''}
            </span>
            {it.note && <span className="tl-note">{it.note}</span>}
          </span>
        </button>
      ))}
      {hasMore && onShowMore && (
        <button type="button" className="btn sm" style={{ alignSelf: 'center', marginTop: 8 }} onClick={onShowMore}>
          Xem thêm ({totalCount! - rows.length} mục còn lại)
        </button>
      )}
    </div>
  );
}
