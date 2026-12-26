import { NextResponse } from 'next/server';

export function jsonError(status: number, code: string, message: string): NextResponse {
  return NextResponse.json({ error: code, message }, { status });
}

export function dbErrorResponse(err: unknown): NextResponse {
  console.error('[api] unexpected error', err);
  return jsonError(500, 'internal_error', 'Có lỗi máy chủ, vui lòng thử lại.');
}
