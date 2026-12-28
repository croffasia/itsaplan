ALTER TABLE "agent_trace" ADD COLUMN "session_id" text;--> statement-breakpoint
ALTER TABLE "agent_trace" ADD COLUMN "truncated" boolean DEFAULT false NOT NULL;