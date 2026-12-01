-- Row Level Security: org isolation (safety net for direct Supabase client access).
--
-- * Claim path is Clerk's native Supabase integration (session token v2):
--     auth.jwt() -> 'o' ->> 'id'   (active Clerk organization ID)
-- * Drizzle connects as `postgres` and BYPASSES RLS. App code must still filter
--   every query by organization_id explicitly (03-roles-permissions.md).
-- * Policies apply to the `authenticated` role only; `anon` has no policy → no access.
-- * `(select auth.jwt())` is evaluated once per statement (Supabase perf guidance).

-- organizations: PK is the Clerk org ID (no organization_id column)
ALTER TABLE "organizations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "org_isolation" ON "organizations"
  AS PERMISSIVE FOR ALL TO authenticated
  USING ("id" = ((select auth.jwt()) -> 'o' ->> 'id'))
  WITH CHECK ("id" = ((select auth.jwt()) -> 'o' ->> 'id'));--> statement-breakpoint

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'users',
    'projects',
    'project_members',
    'tasks',
    'timesheets',
    'time_entries',
    'activity_categories',
    'category_rules',
    'activity_samples',
    'screenshots',
    'attendance_records',
    'away_entries',
    'holidays',
    'notifications',
    'audit_logs',
    'agent_api_keys'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY "org_isolation" ON %I AS PERMISSIVE FOR ALL TO authenticated '
      'USING (organization_id = ((select auth.jwt()) -> ''o'' ->> ''id'')) '
      'WITH CHECK (organization_id = ((select auth.jwt()) -> ''o'' ->> ''id''))',
      t
    );
  END LOOP;
END
$$;
