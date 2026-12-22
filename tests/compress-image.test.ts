import { describe, it, expect, vi, afterEach } from 'vitest';
import { compressImage } from '../app/lib/compress-image';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('compressImage decode handling', () => {
  it('maps a rejected createImageBitmap + failing <img> fallback to Error(decode)', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new DOMException('bad', 'EncodingError')));
    class FakeImage {
      onload: (() => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      set src(_v: string) {
        setTimeout(() => this.onerror?.(new Event('error')), 0);
      }
    }
    vi.stubGlobal('Image', FakeImage);
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    await expect(compressImage(new File(['not-an-image'], 'bad.jpg', { type: 'image/jpeg' }))).rejects.toThrow('decode');
  });

  it('maps a missing 2d canvas context to Error(decode)', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width: 3200, height: 1600 }));
    // jsdom has no canvas 2d context, so this exercises the !ctx guard.
    await expect(compressImage(new File(['x'], 'big.jpg', { type: 'image/jpeg' }))).rejects.toThrow('decode');
  });
});
