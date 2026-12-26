'use client';

// Zoom controls (zoom in/out, fit-to-fit) positioned over the map. Pure presentational — takes callbacks.

import React from 'react';
import { Icon } from '../ui/icons';

export default function MapControls({ zoomAt, center, onFit }: { zoomAt: (factor: number, px: number, py: number) => void; center: { x: number; y: number }; onFit: () => void }) {
  return (
    <div className="zoomctl">
      <button type="button" id="zin" aria-label="Phóng to" onClick={() => zoomAt(1.6, center.x, center.y)}>
        <Icon name="plus" />
      </button>
      <button type="button" id="zout" aria-label="Thu nhỏ" onClick={() => zoomAt(1 / 1.6, center.x, center.y)}>
        <Icon name="minus" />
      </button>
      <button type="button" id="zfit" aria-label="Xem toàn bản đồ" onClick={onFit}>
        <Icon name="fit" />
      </button>
    </div>
  );
}
