CREATE TABLE "agent_approval" (
	"id" serial PRIMARY KEY NOT NULL,
	"team_id" integer NOT NULL,
	"project_id" integer,
	"agent_id" integer NOT NULL,
	"run_id" integer,
	"thread_id" text,
	"issue_id" integer,
	"requested_by_user_id" text,
	"assignee_user_id" text,
	"channel_id" integer,
	"action" text NOT NULL,
	"title" text NOT NULL,
	"refs" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"subject" jsonb,
	"comment_id" text,
	"tool" text NOT NULL,
	"agent_tool_id" integer,
	"args" jsonb NOT NULL,
	"bound_project_ids" integer[],
	"status" text DEFAULT 'pending' NOT NULL,
	"decided_by_user_id" text,
	"decided_at" timestamp with time zone,
	"comment" text,
	"result" text,
	"failed" boolean DEFAULT false NOT NULL,
	"continued_run_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_approval_status_check" CHECK ("agent_approval"."status" IN ('pending', 'approved', 'rejected', 'canceled'))
);
--> statement-breakpoint
CREATE TABLE "agent_approval_rule" (
	"team_id" integer NOT NULL,
	"action" text NOT NULL,
	CONSTRAINT "agent_approval_rule_team_id_action_pk" PRIMARY KEY("team_id","action")
);
--> statement-breakpoint
ALTER TABLE "agent_run" DROP CONSTRAINT "agent_run_trigger_check";--> statement-breakpoint
ALTER TABLE "agent_approval" ADD CONSTRAINT "agent_approval_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_approval" ADD CONSTRAINT "agent_approval_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_approval" ADD CONSTRAINT "agent_approval_agent_id_ai_agent_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."ai_agent"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_approval" ADD CONSTRAINT "agent_approval_run_id_agent_run_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."agent_run"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_approval" ADD CONSTRAINT "agent_approval_issue_id_issue_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issue"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_approval" ADD CONSTRAINT "agent_approval_requested_by_user_id_user_id_fk" FOREIGN KEY ("requested_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_approval" ADD CONSTRAINT "agent_approval_assignee_user_id_user_id_fk" FOREIGN KEY ("assignee_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_approval" ADD CONSTRAINT "agent_approval_agent_tool_id_agent_tool_id_fk" FOREIGN KEY ("agent_tool_id") REFERENCES "public"."agent_tool"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_approval" ADD CONSTRAINT "agent_approval_decided_by_user_id_user_id_fk" FOREIGN KEY ("decided_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_approval" ADD CONSTRAINT "agent_approval_continued_run_id_agent_run_id_fk" FOREIGN KEY ("continued_run_id") REFERENCES "public"."agent_run"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_approval_rule" ADD CONSTRAINT "agent_approval_rule_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_approval_team_idx" ON "agent_approval" USING btree ("team_id","status","id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "agent_approval_project_idx" ON "agent_approval" USING btree ("project_id","status","id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "agent_approval_assignee_idx" ON "agent_approval" USING btree ("assignee_user_id","status","id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "agent_approval_run_idx" ON "agent_approval" USING btree ("run_id") WHERE "agent_approval"."run_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "agent_approval_continued_run_idx" ON "agent_approval" USING btree ("continued_run_id") WHERE "agent_approval"."continued_run_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "agent_approval_issue_idx" ON "agent_approval" USING btree ("issue_id") WHERE "agent_approval"."issue_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "agent_approval_thread_idx" ON "agent_approval" USING btree ("thread_id") WHERE "agent_approval"."thread_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "agent_approval_comment_idx" ON "agent_approval" USING btree ("comment_id") WHERE "agent_approval"."comment_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_run" ADD CONSTRAINT "agent_run_trigger_check" CHECK ("agent_run"."trigger" IN ('mention', 'delegation', 'field', 'schedule', 'manual', 'status', 'event', 'api', 'approval'));--> statement-breakpoint
-- One marker for the approval requests of a team: a request may have no project.
CREATE FUNCTION rev_agent_approval() RETURNS trigger AS $$
DECLARE r agent_approval%ROWTYPE;
BEGIN
  IF TG_OP = 'DELETE' THEN r := OLD; ELSE r := NEW; END IF;
  IF EXISTS (SELECT 1 FROM team WHERE id = r.team_id) THEN
    PERFORM bump_rev('team-approvals:' || r.team_id, NULL);
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER agent_approval_rev AFTER INSERT OR UPDATE OR DELETE ON agent_approval
  FOR EACH ROW EXECUTE FUNCTION rev_agent_approval();
--> statement-breakpoint
-- A deleted team takes its markers with it.
CREATE OR REPLACE FUNCTION rev_team_documents_cleanup() RETURNS trigger AS $$
BEGIN
  DELETE FROM revision
  WHERE scope IN ('team-documents:' || OLD.id, 'team-approvals:' || OLD.id);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
