'use client';

// Small inline SVG icon set, ported from the prototype's ICONS table + ico(). Presentational only.

import React from 'react';

type IconName =
  | 'camera'
  | 'plus'
  | 'minus'
  | 'fit'
  | 'star'
  | 'check'
  | 'back'
  | 'trash'
  | 'download'
  | 'image'
  | 'upload'
  | 'refresh'
  | 'sun'
  | 'moon'
  | 'logo'
  | 'shield';

export function Icon({ name, className }: { name: IconName; className?: string }) {
  const cls = className ? `ico ${className}` : 'ico';
  return (
    <svg viewBox="0 0 24 24" className={cls} aria-hidden="true">
      {name === 'camera' && (
        <>
          <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
          <circle cx="12" cy="13" r="4" />
        </>
      )}
      {name === 'plus' && <path d="M12 5v14M5 12h14" />}
      {name === 'minus' && <path d="M5 12h14" />}
      {name === 'fit' && <path d="M9 4v4a3 3 0 0 1-3 3H4M15 4h2a3 3 0 0 1 3 3v2M15 20h2a3 3 0 0 0 3-3v-2M9 20H7a3 3 0 0 1-3-3v-2" />}
      {name === 'star' && <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />}
      {name === 'check' && <path d="M3 12l6 6L21 6" />}
      {name === 'back' && <path d="M19 12H5M12 19l-7-7 7-7" />}
      {name === 'trash' && <path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m2 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />}
      {name === 'download' && <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" />}
      {name === 'image' && (
        <>
          <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
          <circle cx="8.5" cy="8.5" r="1.5" />
          <path d="M21 15l-5-5L5 21" />
        </>
      )}
      {name === 'upload' && <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12" />}
      {name === 'refresh' && (
        <>
          <path d="M21 2v6h-6M3 12a9 9 0 0 1 15.36-6.36L21 8" />
          <path d="M3 22v-6h6M21 12a9 9 0 0 1-15.36 6.36L3 16" />
        </>
      )}
      {name === 'sun' && (
        <>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
        </>
      )}
      {name === 'moon' && <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />}
      {name === 'logo' && (
        <>
          <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
          <circle cx="12" cy="10" r="3" />
        </>
      )}
      {name === 'shield' && (
        <>
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          <path d="M9 12l2 2 4-4" />
        </>
      )}
    </svg>
  );
}
