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
      // Supabase transaction pooler (port 6543): prepared statements HANG under
      // concurrency (measured), so keep them off. Cost: each parameterized query
      // is 2 round trips (parse/describe + execute) instead of 1.
      prepare: false,
      // Pool size is per server process; Supavisor multiplexes these onto its own
      // small backend pool, so client-side connections are cheap. The dashboards
      // fire ~10 independent queries in one Promise.all; with ~170ms RTT to the
      // DB region, a pool of 1 serialises them (measured ≈2.8s for 7 queries)
      // vs ≈0.4s at 10. Override with DB_POOL_MAX (e.g. 1–3 on serverless).
      max: Number(process.env.DB_POOL_MAX) || 10,
      // Fail fast on a stuck TCP/TLS handshake instead of the 30s default.
      connect_timeout: 10,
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
