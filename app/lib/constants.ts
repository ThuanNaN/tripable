// Constant tables ported verbatim from tripable-raw/web/index.html.

import type { Region } from './types';

/** Region table: display name (n), short label (s), Tailwind color token var (--r*), code (m). */
export const REG: Record<Region, { n: string; s: string; c: string; m: string }> = {
  tdmnpb: { n: 'Trung du và miền núi phía Bắc', s: 'Miền núi phía Bắc', c: '--r1', m: 'MNB' },
  dbsh: { n: 'Đồng bằng sông Hồng', s: 'ĐB sông Hồng', c: '--r2', m: 'ĐBSH' },
  btb: { n: 'Bắc Trung Bộ và Duyên hải miền Trung', s: 'Miền Trung', c: '--r3', m: 'MT' },
  tn: { n: 'Tây Nguyên', s: 'Tây Nguyên', c: '--r4', m: 'TN' },
  dnb: { n: 'Đông Nam Bộ', s: 'Đông Nam Bộ', c: '--r5', m: 'ĐNB' },
  dbscl: { n: 'Đồng bằng sông Cửu Long', s: 'ĐB sông Cửu Long', c: '--r6', m: 'ĐBSCL' },
};

/** Solid palette used by the PNG export (hex, not CSS tokens). */
export const EXPORT_PAL: Record<Region, string> = {
  tdmnpb: '#3f8f6a',
  dbsh: '#e3a62f',
  btb: '#3b82c4',
  tn: '#8a64c8',
  dnb: '#d9709c',
  dbscl: '#2aa7a0',
};

export const ISL_INFO: Record<string, string> = {

  'hoang-sa':'Quần đảo Hoàng Sa thuộc thành phố Đà Nẵng. Đây là điểm đặc biệt, không tính vào số tỉnh.',
  'truong-sa':'Quần đảo Trường Sa thuộc tỉnh Khánh Hòa. Đây là điểm đặc biệt, không tính vào số tỉnh.'
};

/** Policy version gate — consent must match this to allow first upload. */
export const POLICY_V = '2026-12-19';

/** Demo provinces for guest mode (must be real province ids from vn63.json). */
export const DEMO_IDS: string[] = [
  'ha-noi', 'hai-phong', 'quang-ninh', 'ninh-binh', 'lao-cai', 'ha-giang', 'thanh-hoa',
  'nghe-an', 'thua-thien-hue', 'da-nang', 'quang-nam', 'khanh-hoa', 'lam-dong', 'dak-lak',
  'gia-lai', 'tp-ho-chi-minh', 'ba-ria-vung-tau', 'binh-duong', 'can-tho', 'kien-giang',
  'ca-mau', 'an-giang', 'tien-giang'
];

/** Map projection constants. */
export const LON0 = 102;
export const LAT0 = 24;
export const SC = 60;
export const KX = Math.cos(15.5 * Math.PI / 180);
export const NS = 'http://www.w3.org/2000/svg';

/** GPS status labels + severity class used across the UI. */
export const GPS_TAG: Record<'in' | 'out' | 'none' | 'skip', [string, string]> = {
  in: ['GPS khớp', 'ok'],
  skip: ['Điểm đặc biệt', ''],
  none: ['Chưa xác minh GPS', 'warn'],
  out: ['GPS lệch', 'warn']
};
