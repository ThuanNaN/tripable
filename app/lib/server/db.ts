import { Pool, type QueryResult, type QueryResultRow } from 'pg';

declare global {
  var __tripablePgPool: Pool | undefined;
}

export function getPool(): Pool {
  if (!globalThis.__tripablePgPool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL is not configured');
    }
    globalThis.__tripablePgPool = new Pool({
      connectionString,
      max: Number(process.env.PG_POOL_MAX || 10),
    });
  }
  return globalThis.__tripablePgPool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[],
): Promise<QueryResult<T>> {
  return getPool().query<T>(text, params);
}
