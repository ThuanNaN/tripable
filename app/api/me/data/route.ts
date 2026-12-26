import { NextResponse } from 'next/server';
import { getSessionUser } from '@/app/lib/server/auth';
import { query } from '@/app/lib/server/db';
import { removePhotoFile } from '@/app/lib/server/photos';
import { dbErrorResponse, jsonError } from '@/app/lib/server/errors';

export async function DELETE() {
  try {
    const user = await getSessionUser();
    if (!user) return jsonError(401, 'unauthorized', 'Chưa đăng nhập.');

    const photosRes = await query<{ filename: string }>(
      'SELECT filename FROM photos WHERE user_id = $1',
      [user.id],
    );
    await query('DELETE FROM checkins WHERE user_id = $1', [user.id]);
    await query('DELETE FROM photos WHERE user_id = $1', [user.id]);
    await query('UPDATE users SET consent_v = NULL, consent_at = NULL WHERE id = $1', [user.id]);

    for (const row of photosRes.rows) {
      await removePhotoFile(row.filename).catch(() => {});
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return dbErrorResponse(err);
  }
}
