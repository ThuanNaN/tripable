'use client';

// Zoom controls (zoom in/out, fit-to-fit) positioned over the map. Pure presentational — takes callbacks.

import React from 'react';

export default function MapControls({ zoomAt, center, onFit }: { zoomAt: (factor: number, px: number, py: number) => void; center: { x: number; y: number }; onFit: () => void }) {
  return (
    <div className="zoomctl">
      <button type="button" id="zin" aria-label="Phóng to" onClick={() => zoomAt(1.6, center.x, center.y)}>
        <svg viewBox="0 0 24 24" className="ico" aria-hidden="true">
          <path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <button type="button" id="zout" aria-label="Thu nhỏ" onClick={() => zoomAt(1 / 1.6, center.x, center.y)}>
        <svg viewBox="0 0 24 24" className="ico" aria-hidden="true">
          <path d="M5 12h14" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <button type="button" id="zfit" aria-label="Xem toàn bản đồ" onClick={onFit}>
        <svg viewBox="0 0 24 24" className="ico" aria-hidden="true">
          <path d="M9 4v4a3 3 0 0 1-3 3H4M15 4h2a3 3 0 0 1 3 3v2M15 20h2a3 3 0 0 0 3-3v-2M9 20H7a3 3 0 0 1-3-3v-2" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
    </div>
  );
}
