import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB hard cap (client compresses to <= 1 MB JPEG)

const MIME_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

export function getUploadDir(): string {
  return path.resolve(process.env.UPLOAD_DIR || './data/uploads');
}

export function isAllowedMime(mime: string): boolean {
  return Object.prototype.hasOwnProperty.call(MIME_EXT, mime);
}

function safeResolve(filename: string): string {
  const dir = getUploadDir();
  const resolved = path.resolve(dir, path.basename(filename));
  if (!resolved.startsWith(dir + path.sep)) {
    throw new Error('invalid_photo_path');
  }
  return resolved;
}

export async function savePhotoFile(bytes: Buffer, mimeType: string): Promise<{ id: string; filename: string }> {
  const ext = MIME_EXT[mimeType];
  if (!ext) throw new Error('unsupported_type');
  const dir = getUploadDir();
  await mkdir(dir, { recursive: true });
  const id = randomUUID();
  const filename = `${id}${ext}`;
  await writeFile(safeResolve(filename), bytes);
  return { id, filename };
}

export async function readPhotoFile(filename: string): Promise<Buffer> {
  return readFile(safeResolve(filename));
}

export async function removePhotoFile(filename: string): Promise<void> {
  try {
    await unlink(safeResolve(filename));
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') throw err;
  }
}
