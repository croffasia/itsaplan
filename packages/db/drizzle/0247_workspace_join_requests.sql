CREATE TABLE "workspace_join_request" (
	"id" serial PRIMARY KEY NOT NULL,
	"workspace_id" integer NOT NULL,
	"user_id" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"project_id" integer,
	"role_id" integer,
	"responded_by_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"responded_at" timestamp with time zone,
	CONSTRAINT "workspace_join_request_status_check" CHECK ("workspace_join_request"."status" IN ('pending', 'accepted', 'declined'))
);
--> statement-breakpoint
ALTER TABLE "notification" DROP CONSTRAINT "notification_type_check";--> statement-breakpoint
ALTER TABLE "notification" DROP CONSTRAINT "notification_target_check";--> statement-breakpoint
ALTER TABLE "notification" DROP CONSTRAINT "notification_project_check";--> statement-breakpoint
ALTER TABLE "notification" ADD COLUMN "join_request_id" integer;--> statement-breakpoint
ALTER TABLE "workspace_join_request" ADD CONSTRAINT "workspace_join_request_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_join_request" ADD CONSTRAINT "workspace_join_request_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_join_request" ADD CONSTRAINT "workspace_join_request_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_join_request" ADD CONSTRAINT "workspace_join_request_role_id_team_role_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."team_role"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_join_request" ADD CONSTRAINT "workspace_join_request_responded_by_user_id_user_id_fk" FOREIGN KEY ("responded_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "workspace_join_request_uq" ON "workspace_join_request" USING btree ("workspace_id","user_id");--> statement-breakpoint
CREATE INDEX "workspace_join_request_user_idx" ON "workspace_join_request" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_join_request_id_workspace_join_request_id_fk" FOREIGN KEY ("join_request_id") REFERENCES "public"."workspace_join_request"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notification_join_request_idx" ON "notification" USING btree ("join_request_id") WHERE "notification"."join_request_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_type_check" CHECK ("notification"."type" IN ('assigned', 'mentioned', 'commented', 'state_changed', 'reacted', 'join_request'));--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_target_check" CHECK (num_nonnulls("notification"."issue_id", "notification"."document_id", "notification"."join_request_id") = 1);--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_project_check" CHECK ("notification"."project_id" IS NOT NULL OR "notification"."document_id" IS NOT NULL OR "notification"."join_request_id" IS NOT NULL);--> statement-breakpoint

-- The requester's marker: the start page of a person waiting to be let in watches it.
CREATE FUNCTION rev_join_request() RETURNS trigger AS $$
DECLARE
  r workspace_join_request%ROWTYPE;
BEGIN
  IF TG_OP = 'DELETE' THEN r := OLD; ELSE r := NEW; END IF;
  PERFORM bump_rev('join-requests:' || r.user_id, NULL);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint

CREATE TRIGGER workspace_join_request_rev AFTER INSERT OR UPDATE OR DELETE ON workspace_join_request
  FOR EACH ROW EXECUTE FUNCTION rev_join_request();
