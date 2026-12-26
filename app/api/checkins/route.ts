import { NextResponse, connection } from 'next/server';
import { getSessionUser } from '@/app/lib/server/auth';
import { query } from '@/app/lib/server/db';
import { dbErrorResponse, jsonError } from '@/app/lib/server/errors';
import type { CheckInRecord } from '@/app/lib/types';

interface CheckinRow {
  key: string;
  asset_id: string | null;
  checked_at: string;
  taken_at: string | null;
  gps: CheckInRecord['gps'];
  rating: number;
  note: string;
  prov: string | null;
  dname: string | null;
}

export async function GET() {
  await connection();
  try {
    const user = await getSessionUser();
    if (!user) return jsonError(401, 'unauthorized', 'Chưa đăng nhập.');

    const res = await query<CheckinRow>(
      `SELECT key, asset_id, checked_at, taken_at, gps, rating, note, prov, dname
       FROM checkins
       WHERE user_id = $1`,
      [user.id],
    );

    const checkins: Record<string, CheckInRecord> = {};
    for (const row of res.rows) {
      const rec: CheckInRecord = {
        assetId: row.asset_id,
        checkedAt: row.checked_at,
        takenAt: row.taken_at,
        gps: row.gps,
        rating: row.rating,
        note: row.note,
      };
      if (row.prov) rec.prov = row.prov;
      if (row.dname) rec.dname = row.dname;
      checkins[row.key] = rec;
    }

    const consent = user.consentV && user.consentAt ? { v: user.consentV, at: user.consentAt } : null;
    return NextResponse.json({ checkins, consent });
  } catch (err) {
    return dbErrorResponse(err);
  }
}
