// Client-side image compression, ported from tripable-raw (`compressImage`). Shrinks an upload to at most
// 1600px on its longest side and re-encodes as JPEG. Runs entirely in the browser; no bytes leave except via
// store.assets.upload() as a Blob (never raw coordinates).

const MAX = 1600;

type DecodedImage = HTMLImageElement | { width: number; height: number };

function loadViaImg(file: File): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    if (typeof document === 'undefined') return rej(new Error('decode'));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); res(img); };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('decode')); };
    img.src = url;
  });
}

async function loadBitmap(file: File): Promise<DecodedImage> {
  // Prefer createImageBitmap, falling back to an <img> element for formats browsers can't bitmapify.
  // createImageBitmap rejects asynchronously, so it must be awaited inside the try — a synchronous
  // try/catch would never see the failure and the fallback would be unreachable.
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    return loadViaImg(file);
  }
}

export async function compressImage(file: File): Promise<Blob> {
  const bmp = await loadBitmap(file);
  const w0 = 'naturalWidth' in bmp ? bmp.naturalWidth : bmp.width;
  const h0 = 'naturalHeight' in bmp ? bmp.naturalHeight : bmp.height;
  const k = Math.min(1, MAX / Math.max(w0 || 1, h0 || 1));
  const w = Math.max(1, Math.round(w0 * k));
  const h = Math.max(1, Math.round(h0 * k));

  if (typeof document === 'undefined') throw new Error('decode');
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d');
  if (!ctx) throw new Error('decode');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bmp as CanvasImageSource, 0, 0, w, h);
  return await new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('decode'))), 'image/jpeg', 0.82));
}
