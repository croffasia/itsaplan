ALTER TABLE "issue_activity" ADD COLUMN "internal" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "issue_attachment" ADD COLUMN "internal" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_run" ADD COLUMN "internal" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_approval" ADD COLUMN "internal" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_run" ADD COLUMN "open_only" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- A request to approve outlives its run and is then carried out as work of no run. What someone
-- outside the team had an agent ask for would lose the limits of that run, so it goes with it.
CREATE FUNCTION "cancel_open_only_approvals"() RETURNS trigger AS $$
BEGIN
  UPDATE "agent_approval" SET "status" = 'canceled', "decided_at" = now()
    WHERE "run_id" = OLD."id" AND "status" = 'pending';
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "agent_run_cancel_open_only_approvals" BEFORE DELETE ON "agent_run"
  FOR EACH ROW WHEN (OLD."open_only") EXECUTE FUNCTION "cancel_open_only_approvals"();
