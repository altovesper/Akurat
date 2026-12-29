import type { PoolClient, QueryResultRow } from 'pg';
import { pool } from '@/lib/pg-firestore';

/** A short query helper bound to one transaction. */
export interface Sql {
  <T extends QueryResultRow = QueryResultRow>(text: string, params?: unknown[]): Promise<T[]>;
  one<T extends QueryResultRow = QueryResultRow>(text: string, params?: unknown[]): Promise<T | undefined>;
}

function bind(client: PoolClient): Sql {
  const run = async <T extends QueryResultRow>(text: string, params?: unknown[]) => (await client.query<T>(text, params)).rows;
  return Object.assign(run, {
    one: async <T extends QueryResultRow>(text: string, params?: unknown[]) => (await client.query<T>(text, params)).rows[0],
  }) as Sql;
}

async function transaction<T>(setup: string | null, userId: string | null, work: (sql: Sql) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (setup) await client.query(setup);
    if (userId) await client.query("SELECT set_config('app.user_id', $1, true)", [userId]);
    const result = await work(bind(client));
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** Runs as the signed-in person: the row policies in db/001_classroom.sql decide what is visible. */
export const asUser = <T>(userId: string, work: (sql: Sql) => Promise<T>) => transaction('SET LOCAL ROLE akurat_app', userId, work);

/** Runs without row policies. Only for work the caller has already checked, such as grading or joining by code. */
export const asServer = <T>(work: (sql: Sql) => Promise<T>) => transaction(null, null, work);
