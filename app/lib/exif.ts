// EXIF (shutter date) + GPS reading, ported verbatim from tripable-raw/web/index.html.
// PRIVACY: lat/lon are read here and used only to classify the photo as 'in'/'out'. They are never
// written to a check-in record — callers store only the gps label (see map-data.ts).

/** Parsed EXIF fields we care about: a shutter date string ('YYYY:MM:DD HH:mm:ss') and/or lat/lon. */
export interface ExifData {
  date?: string; // EXIF DateTime ('YYYY:MM:DD HH:mm:ss') in UTC local time
  lat?: number; // decimal degrees
  lon?: number; // decimal degrees
}

const NS = 'http://www.w3.org/2000/svg';

export function readExif(buf: ArrayBuffer): ExifData {
  const v = new DataView(buf);
  if (v.byteLength < 12 || v.getUint16(0) !== 0xffd8) return {};
  let off = 2;
  while (off < v.byteLength - 4) {
    const mk = v.getUint16(off);
    off += 2;
    if (mk === 0xffe1) {
      if (v.getUint32(off + 2) === 0x45786966 /* "Exif" */) return parseTiff(v, off + 8);
      off += v.getUint16(off);
    } else if ((mk & 0xff00) === 0xff00 && mk !== 0xffd8 && mk !== 0xffda) {
      off += v.getUint16(off);
    } else break;
  }
  return {};
}

function parseTiff(v: DataView, t: number): ExifData {
  const le = v.getUint16(t) === 0x4949; // 'II' little-endian vs 'MM' big-endian
  const g16 = (o: number) => v.getUint16(o, le);
  const g32 = (o: number) => v.getUint32(o, le);
  if (g16(t + 2) !== 42) return {};

  const out: ExifData = {};
  const ifd = (off: number, fn: (tag: number, type: number, count: number, vo: number) => void) => {
    const n = g16(off);
    for (let i = 0; i < n && i < 200; i++) {
      const e = off + 2 + i * 12;
      fn(g16(e), g16(e + 2), g32(e + 4), e + 8);
    }
  };
  const str = (count: number, vo: number) => {
    const p = count > 4 ? t + g32(vo) : vo;
    let s = '';
    for (let i = 0; i < count - 1; i++) s += String.fromCharCode(v.getUint8(p + i));
    return s;
  };
  const rats = (count: number, vo: number): number[] => {
    const p = t + g32(vo);
    const a: number[] = [];
    for (let i = 0; i < count; i++) {
      const d = g32(p + i * 8 + 4);
      a.push(d ? g32(p + i * 8) / d : 0);
    }
    return a;
  };

  let exifPtr = 0;
  let gpsPtr = 0;
  ifd(t + g32(t + 4), (tag, _type, count, vo) => {
    if (tag === 0x8769) exifPtr = g32(vo); // ExIF SubIFD
    else if (tag === 0x8825) gpsPtr = g32(vo); // GPS SubIFD
    else if (tag === 0x0132 && !out.date) out.date = str(count, vo); // DateTime
  });

  if (exifPtr) {
    ifd(t + exifPtr, (tag, _type, count, vo) => {
      if (tag === 0x9003) out.date = str(count, vo); // DateTimeOriginal
    });
  }

  if (gpsPtr) {
    const g: { latRef?: string; lonRef?: string; lat?: number[]; lon?: number[] } = {};
    ifd(t + gpsPtr, (tag, _type, count, vo) => {
      if (tag === 1) g.latRef = str(count, vo);
      else if (tag === 3) g.lonRef = str(count, vo);
      else if (tag === 2) g.lat = rats(count, vo); // Latitude
      else if (tag === 4) g.lon = rats(count, vo); // Longitude
    });
    if (g.lat && g.lon && g.lat.length >= 3 && g.lon.length >= 3) {
      let la = g.lat[0] + g.lat[1] / 60 + g.lat[2] / 3600;
      let lo = g.lon[0] + g.lon[1] / 60 + g.lon[2] / 3600;
      if (g.latRef === 'S') la = -la;
      if (g.lonRef === 'W') lo = -lo;
      if (isFinite(la) && isFinite(lo) && (la || lo)) {
        out.lat = la;
        out.lon = lo;
      }
    }
  }

  return out;
}

/** Read EXIF from the first bytes of a File/Blob. Safe no-op if unavailable. */
export async function readExifFile(file: File | Blob): Promise<ExifData> {
  try {
    const slice = typeof file.slice === 'function' ? file.slice(0, 262144) : await (await fetch(URL.createObjectURL(file))).blob();
    return readExif(await slice.arrayBuffer());
  } catch {
    return {};
  }
}

/** Convert an EXIF DateTime ('YYYY:MM:DD HH:mm:ss') into a local ISO timestamp, or null if absent. */
export function exifToLocal(d?: string): string | null {
  const m = /^(\d{4}):(\d\d):(\d\d) (\d\d:\d\d:\d\d)/.exec(d || '');
  return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}` : null;
}
