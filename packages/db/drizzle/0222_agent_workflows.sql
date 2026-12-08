CREATE TABLE "agent_workflow" (
	"id" serial PRIMARY KEY NOT NULL,
	"project_id" integer NOT NULL,
	"name" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"graph" jsonb NOT NULL,
	"schedule_checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_workflow_status_check" CHECK ("agent_workflow"."status" IN ('active', 'paused'))
);
--> statement-breakpoint
CREATE TABLE "agent_workflow_run" (
	"id" serial PRIMARY KEY NOT NULL,
	"workflow_id" integer NOT NULL,
	"trigger_node_id" text NOT NULL,
	"trigger_type" text NOT NULL,
	"issue_id" integer,
	"input" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"error" text,
	"started_by_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "agent_workflow_run_status_check" CHECK ("agent_workflow_run"."status" IN ('running', 'success', 'failed', 'canceled'))
);
--> statement-breakpoint
CREATE TABLE "agent_workflow_run_step" (
	"id" serial PRIMARY KEY NOT NULL,
	"run_id" integer NOT NULL,
	"node_id" text NOT NULL,
	"name" text NOT NULL,
	"agent_id" integer,
	"round" integer DEFAULT 1 NOT NULL,
	"agent_run_id" integer,
	"status" text DEFAULT 'running' NOT NULL,
	"task" text NOT NULL,
	"input" text DEFAULT '' NOT NULL,
	"notes" text,
	"output" text,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "agent_workflow_run_step_status_check" CHECK ("agent_workflow_run_step"."status" IN ('running', 'success', 'sent_back', 'failed', 'canceled'))
);
--> statement-breakpoint
ALTER TABLE "agent_workflow" ADD CONSTRAINT "agent_workflow_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_workflow" ADD CONSTRAINT "agent_workflow_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_workflow_run" ADD CONSTRAINT "agent_workflow_run_workflow_id_agent_workflow_id_fk" FOREIGN KEY ("workflow_id") REFERENCES "public"."agent_workflow"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_workflow_run" ADD CONSTRAINT "agent_workflow_run_issue_id_issue_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issue"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_workflow_run" ADD CONSTRAINT "agent_workflow_run_started_by_user_id_user_id_fk" FOREIGN KEY ("started_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_workflow_run_step" ADD CONSTRAINT "agent_workflow_run_step_run_id_agent_workflow_run_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."agent_workflow_run"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_workflow_run_step" ADD CONSTRAINT "agent_workflow_run_step_agent_id_ai_agent_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."ai_agent"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_workflow_run_step" ADD CONSTRAINT "agent_workflow_run_step_agent_run_id_agent_run_id_fk" FOREIGN KEY ("agent_run_id") REFERENCES "public"."agent_run"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_workflow_project_idx" ON "agent_workflow" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "agent_workflow_run_workflow_idx" ON "agent_workflow_run" USING btree ("workflow_id","id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "agent_workflow_run_step_run_idx" ON "agent_workflow_run_step" USING btree ("run_id","id");--> statement-breakpoint
CREATE INDEX "agent_workflow_run_step_agent_run_idx" ON "agent_workflow_run_step" USING btree ("agent_run_id") WHERE "agent_workflow_run_step"."agent_run_id" IS NOT NULL;--> statement-breakpoint
CREATE FUNCTION rev_agent_workflow() RETURNS trigger AS $$
DECLARE r record; p integer;
BEGIN
  IF TG_OP = 'DELETE' THEN r := OLD; ELSE r := NEW; END IF;
  IF TG_TABLE_NAME = 'agent_workflow' THEN
    p := r.project_id;
  ELSIF TG_TABLE_NAME = 'agent_workflow_run' THEN
    SELECT w.project_id INTO p FROM agent_workflow w WHERE w.id = r.workflow_id;
  ELSE
    SELECT w.project_id INTO p FROM agent_workflow_run wr
      JOIN agent_workflow w ON w.id = wr.workflow_id WHERE wr.id = r.run_id;
  END IF;
  IF p IS NOT NULL AND EXISTS (SELECT 1 FROM project WHERE id = p) THEN
    PERFORM bump_rev('workflows:' || p, p);
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER agent_workflow_rev AFTER INSERT OR UPDATE OR DELETE ON agent_workflow
  FOR EACH ROW EXECUTE FUNCTION rev_agent_workflow();
--> statement-breakpoint
CREATE TRIGGER agent_workflow_run_rev AFTER INSERT OR UPDATE OR DELETE ON agent_workflow_run
  FOR EACH ROW EXECUTE FUNCTION rev_agent_workflow();
--> statement-breakpoint
CREATE TRIGGER agent_workflow_run_step_rev AFTER INSERT OR UPDATE OR DELETE ON agent_workflow_run_step
  FOR EACH ROW EXECUTE FUNCTION rev_agent_workflow();
