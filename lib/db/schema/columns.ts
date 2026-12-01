import { sql } from 'drizzle-orm';
import { text, timestamp, uuid } from 'drizzle-orm/pg-core';

/** Shared column builders (see 02-database-schema.md → Conventions). */

/** `id UUID PRIMARY KEY DEFAULT gen_random_uuid()` */
export const uuidPk = () => uuid('id').primaryKey().defaultRandom();

/** `timestamptz`, returned as JS `Date` (always UTC). */
export const tstz = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

export const createdAt = () => tstz('created_at').notNull().defaultNow();

export const updatedAt = () =>
  tstz('updated_at')
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

/** Clerk org ID (`org_xxx`). FK to organizations is added per table. */
export const organizationIdColumn = () => text('organization_id').notNull();

/** SQL helper for `CHECK (col IN (...))` constraints on text enums. */
export const inList = (values: readonly string[]) =>
  sql.raw(values.map((v) => `'${v.replace(/'/g, "''")}'`).join(', '));
