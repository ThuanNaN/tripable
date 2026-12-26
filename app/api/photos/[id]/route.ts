import { NextResponse } from 'next/server';
import { getSessionUser } from '@/app/lib/server/auth';
import { query } from '@/app/lib/server/db';
import { readPhotoFile, removePhotoFile } from '@/app/lib/server/photos';
import { isValidPhotoId } from '@/app/lib/server/validation';
import { dbErrorResponse, jsonError } from '@/app/lib/server/errors';

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, ctx: Ctx) {
  try {
    const user = await getSessionUser();
    if (!user) return jsonError(401, 'unauthorized', 'Chưa đăng nhập.');

    const { id } = await ctx.params;
    if (!isValidPhotoId(id)) return jsonError(400, 'invalid_id', 'Mã ảnh không hợp lệ.');

    const res = await query<{ filename: string; mime_type: string }>(
      'SELECT filename, mime_type FROM photos WHERE id = $1 AND user_id = $2',
      [id, user.id],
    );
    const row = res.rows[0];
    if (!row) return jsonError(404, 'not_found', 'Không tìm thấy ảnh.');

    const bytes = await readPhotoFile(row.filename);
    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        'Content-Type': row.mime_type,
        'Cache-Control': 'private, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
      return jsonError(404, 'not_found', 'Không tìm thấy tệp ảnh.');
    }
    return dbErrorResponse(err);
  }
}

export async function DELETE(_request: Request, ctx: Ctx) {
  try {
    const user = await getSessionUser();
    if (!user) return jsonError(401, 'unauthorized', 'Chưa đăng nhập.');

    const { id } = await ctx.params;
    if (!isValidPhotoId(id)) return jsonError(400, 'invalid_id', 'Mã ảnh không hợp lệ.');

    const res = await query<{ filename: string }>(
      'DELETE FROM photos WHERE id = $1 AND user_id = $2 RETURNING filename',
      [id, user.id],
    );
    const row = res.rows[0];
    if (row) {
      await removePhotoFile(row.filename).catch(() => {});
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return dbErrorResponse(err);
  }
}
