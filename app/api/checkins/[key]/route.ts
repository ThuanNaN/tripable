import { NextResponse } from 'next/server';
import { getSessionUser } from '@/app/lib/server/auth';
import { query } from '@/app/lib/server/db';
import { isValidCheckinKey, pickCheckinFields } from '@/app/lib/server/validation';
import { dbErrorResponse, jsonError } from '@/app/lib/server/errors';

type Ctx = { params: Promise<{ key: string }> };

async function assertPhotoOwner(userId: string, assetId: string | null | undefined): Promise<boolean> {
  if (!assetId) return true;
  const res = await query('SELECT 1 FROM photos WHERE id = $1 AND user_id = $2', [assetId, userId]);
  return Boolean(res.rowCount && res.rowCount > 0);
}

export async function PUT(request: Request, ctx: Ctx) {
  try {
    const user = await getSessionUser();
    if (!user) return jsonError(401, 'unauthorized', 'Chưa đăng nhập.');

    const { key } = await ctx.params;
    if (!isValidCheckinKey(key)) return jsonError(400, 'invalid_key', 'Mã khu vực không hợp lệ.');

    const body = await request.json().catch(() => null);
    const data = pickCheckinFields(body);
    if (!(await assertPhotoOwner(user.id, data.assetId))) {
      return jsonError(403, 'forbidden_asset', 'Ảnh không thuộc tài khoản này.');
    }

    const checkedAt = data.checkedAt || new Date().toISOString();
    const gps = data.gps || 'none';
    const rating = data.rating ?? 0;
    const note = data.note ?? '';

    await query(
      `INSERT INTO checkins (user_id, key, asset_id, checked_at, taken_at, gps, rating, note, prov, dname)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       ON CONFLICT (user_id, key) DO UPDATE SET
         asset_id = EXCLUDED.asset_id,
         checked_at = EXCLUDED.checked_at,
         taken_at = EXCLUDED.taken_at,
         gps = EXCLUDED.gps,
         rating = EXCLUDED.rating,
         note = EXCLUDED.note,
         prov = EXCLUDED.prov,
         dname = EXCLUDED.dname`,
      [user.id, key, data.assetId ?? null, checkedAt, data.takenAt ?? null, gps, rating, note, data.prov ?? null, data.dname ?? null],
    );

    return NextResponse.json({ ok: true });
  } catch (err) {
    return dbErrorResponse(err);
  }
}

export async function PATCH(request: Request, ctx: Ctx) {
  try {
    const user = await getSessionUser();
    if (!user) return jsonError(401, 'unauthorized', 'Chưa đăng nhập.');

    const { key } = await ctx.params;
    if (!isValidCheckinKey(key)) return jsonError(400, 'invalid_key', 'Mã khu vực không hợp lệ.');

    const body = await request.json().catch(() => null);
    const patch = pickCheckinFields(body);
    if ('assetId' in patch && !(await assertPhotoOwner(user.id, patch.assetId))) {
      return jsonError(403, 'forbidden_asset', 'Ảnh không thuộc tài khoản này.');
    }

    const sets: string[] = [];
    const vals: unknown[] = [user.id, key];
    const mapCol = (field: keyof typeof patch, col: string) => {
      if (field in patch) {
        vals.push(patch[field] ?? null);
        sets.push(`${col} = $${vals.length}`);
      }
    };
    mapCol('assetId', 'asset_id');
    mapCol('checkedAt', 'checked_at');
    mapCol('takenAt', 'taken_at');
    mapCol('gps', 'gps');
    mapCol('rating', 'rating');
    mapCol('note', 'note');
    mapCol('prov', 'prov');
    mapCol('dname', 'dname');

    if (sets.length === 0) return NextResponse.json({ ok: true });

    await query(
      `UPDATE checkins SET ${sets.join(', ')} WHERE user_id = $1 AND key = $2`,
      vals,
    );
    return NextResponse.json({ ok: true });
  } catch (err) {
    return dbErrorResponse(err);
  }
}

export async function DELETE(_request: Request, ctx: Ctx) {
  try {
    const user = await getSessionUser();
    if (!user) return jsonError(401, 'unauthorized', 'Chưa đăng nhập.');

    const { key } = await ctx.params;
    if (!isValidCheckinKey(key)) return jsonError(400, 'invalid_key', 'Mã khu vực không hợp lệ.');

    await query('DELETE FROM checkins WHERE user_id = $1 AND key = $2', [user.id, key]);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return dbErrorResponse(err);
  }
}
