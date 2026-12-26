import { NextResponse } from 'next/server';
import { getSessionUser } from '@/app/lib/server/auth';
import { query } from '@/app/lib/server/db';
import { isAllowedMime, MAX_PHOTO_BYTES, savePhotoFile } from '@/app/lib/server/photos';
import { dbErrorResponse, jsonError } from '@/app/lib/server/errors';

export async function POST(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return jsonError(401, 'unauthorized', 'Chưa đăng nhập.');

    const contentType = request.headers.get('content-type') || '';
    let bytes: Buffer;
    let mimeType: string;

    if (contentType.includes('multipart/form-data')) {
      const form = await request.formData();
      const file = form.get('file');
      if (!(file instanceof File)) {
        return jsonError(400, 'invalid_argument', 'Thiếu tệp ảnh.');
      }
      mimeType = file.type || 'image/jpeg';
      if (!isAllowedMime(mimeType)) {
        return jsonError(415, 'unsupported_type', 'Định dạng ảnh này chưa được hỗ trợ.');
      }
      if (file.size > MAX_PHOTO_BYTES) {
        return jsonError(413, 'too_large', 'Ảnh quá lớn.');
      }
      bytes = Buffer.from(await file.arrayBuffer());
    } else {
      mimeType = contentType.split(';')[0]?.trim() || 'image/jpeg';
      if (!isAllowedMime(mimeType)) {
        return jsonError(415, 'unsupported_type', 'Định dạng ảnh này chưa được hỗ trợ.');
      }
      bytes = Buffer.from(await request.arrayBuffer());
      if (bytes.byteLength === 0) {
        return jsonError(400, 'invalid_argument', 'Tệp ảnh rỗng.');
      }
      if (bytes.byteLength > MAX_PHOTO_BYTES) {
        return jsonError(413, 'too_large', 'Ảnh quá lớn.');
      }
    }

    const { id, filename } = await savePhotoFile(bytes, mimeType);
    await query(
      'INSERT INTO photos (id, user_id, mime_type, size_bytes, filename) VALUES ($1, $2, $3, $4, $5)',
      [id, user.id, mimeType, bytes.byteLength, filename],
    );

    return NextResponse.json({ id }, { status: 201 });
  } catch (err) {
    return dbErrorResponse(err);
  }
}
