import { NextResponse, connection } from 'next/server';
import { getSessionUser } from '@/app/lib/server/auth';
import { dbErrorResponse, jsonError } from '@/app/lib/server/errors';

export async function GET() {
  await connection();
  try {
    const user = await getSessionUser();
    if (!user) return jsonError(401, 'unauthorized', 'Chưa đăng nhập.');
    return NextResponse.json({
      id: user.id,
      email: user.email,
      name: user.name,
      avatar: user.avatar,
    });
  } catch (err) {
    return dbErrorResponse(err);
  }
}
