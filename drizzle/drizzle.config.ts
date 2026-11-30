import { config } from 'dotenv';
import { defineConfig } from 'drizzle-kit';

config({ path: '.env.local' });

// drizzle-kit needs a session/direct connection (port 5432); the transaction
// pooler used by the app at runtime does not support prepared statements.
const url = process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL;
if (!url) {
  throw new Error('Set DIRECT_DATABASE_URL (or DATABASE_URL) in .env.local');
}

export default defineConfig({
  dialect: 'postgresql',
  schema: './lib/db/schema/index.ts',
  out: './drizzle/migrations',
  dbCredentials: { url },
  strict: true,
  verbose: true,
});
