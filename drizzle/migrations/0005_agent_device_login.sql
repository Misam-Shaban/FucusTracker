CREATE TABLE "agent_auth_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text,
	"user_id" text,
	"device_code" text NOT NULL,
	"user_code" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"device_name" text,
	"os_info" text,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_auth_requests_status_check" CHECK ("agent_auth_requests"."status" IN ('pending', 'approved', 'consumed', 'expired'))
);
--> statement-breakpoint
CREATE TABLE "agent_devices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" text NOT NULL,
	"user_id" text NOT NULL,
	"device_name" text NOT NULL,
	"os_info" text,
	"access_token_hash" text NOT NULL,
	"refresh_token_hash" text NOT NULL,
	"access_expires_at" timestamp with time zone NOT NULL,
	"refresh_expires_at" timestamp with time zone NOT NULL,
	"last_used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "audit_logs" DROP CONSTRAINT "audit_logs_target_type_check";--> statement-breakpoint
ALTER TABLE "agent_auth_requests" ADD CONSTRAINT "agent_auth_requests_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_auth_requests" ADD CONSTRAINT "agent_auth_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_devices" ADD CONSTRAINT "agent_devices_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_devices" ADD CONSTRAINT "agent_devices_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "agent_auth_requests_device_code_unique" ON "agent_auth_requests" USING btree ("device_code");--> statement-breakpoint
CREATE UNIQUE INDEX "agent_auth_requests_user_code_unique" ON "agent_auth_requests" USING btree ("user_code");--> statement-breakpoint
CREATE INDEX "agent_auth_requests_expires_idx" ON "agent_auth_requests" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "agent_devices_org_user_idx" ON "agent_devices" USING btree ("organization_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "agent_devices_access_token_hash_unique" ON "agent_devices" USING btree ("access_token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "agent_devices_refresh_token_hash_unique" ON "agent_devices" USING btree ("refresh_token_hash");--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_target_type_check" CHECK ("audit_logs"."target_type" IN ('timesheet', 'user', 'time_entry', 'attendance_record', 'organization', 'activity_category', 'agent_api_key', 'agent_device'));--> statement-breakpoint
-- Row Level Security: org isolation, same policy as 0001_rls.sql. Unapproved
-- auth requests have a NULL organization_id, so they are never visible.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['agent_auth_requests', 'agent_devices']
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
