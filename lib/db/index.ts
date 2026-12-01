import 'server-only';

import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';

import * as schema from './schema';

/**
 * Drizzle client (server-only).
 *
 * NOTE: This connects as the `postgres` role via DATABASE_URL, which BYPASSES RLS.
 * RLS is only a safety net for direct Supabase client access. Every query here
 * MUST filter by `organization_id` explicitly (see 03-roles-permissions.md).
 */
export type Database = PostgresJsDatabase<typeof schema>;

/** A db handle or a transaction (`db.transaction(async (tx) => ...)`). */
export type DbExecutor = Database | Parameters<Parameters<Database['transaction']>[0]>[0];

const globalForDb = globalThis as unknown as {
  pgClient?: postgres.Sql;
  db?: Database;
};

function createDb(): Database {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is not set. Add it to .env.local.');
  }

  const client =
    globalForDb.pgClient ??
    postgres(connectionString, {
      // Supabase transaction pooler (port 6543) does not support prepared statements.
      prepare: false,
      max: 5,
    });

  if (process.env.NODE_ENV !== 'production') globalForDb.pgClient = client;

  return drizzle(client, { schema });
}

/** Lazily create the client so `next build` does not require DATABASE_URL. */
export function getDb(): Database {
  if (!globalForDb.db) globalForDb.db = createDb();
  return globalForDb.db;
}

export const db: Database = new Proxy({} as Database, {
  get(_target, prop) {
    const real = getDb();
    const value: unknown = Reflect.get(real, prop, real);
    return typeof value === 'function' ? value.bind(real) : value;
  },
});
