CREATE TABLE "mattermost_agent_post" (
	"bot_id" integer NOT NULL,
	"post_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mattermost_agent_post_bot_id_post_id_pk" PRIMARY KEY("bot_id","post_id")
);
--> statement-breakpoint
ALTER TABLE "mattermost_agent_bot" DROP CONSTRAINT "mattermost_agent_bot_workspace_agent";--> statement-breakpoint
ALTER TABLE "mattermost_agent_bot" DROP CONSTRAINT "mattermost_agent_bot_agent_id_ai_agent_id_fk";
--> statement-breakpoint
ALTER TABLE "mattermost_agent_bot" ALTER COLUMN "agent_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "mattermost_agent_bot" ADD COLUMN "retired_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "mattermost_agent_bot" ADD COLUMN "heard_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "mattermost_agent_run" ADD COLUMN "answered_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "mattermost_agent_post" ADD CONSTRAINT "mattermost_agent_post_bot_id_mattermost_agent_bot_id_fk" FOREIGN KEY ("bot_id") REFERENCES "public"."mattermost_agent_bot"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mattermost_agent_bot" ADD CONSTRAINT "mattermost_agent_bot_agent_id_ai_agent_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."ai_agent"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "mattermost_agent_bot_workspace_agent" ON "mattermost_agent_bot" USING btree ("workspace_id","agent_id") WHERE "mattermost_agent_bot"."retired_at" IS NULL;--> statement-breakpoint
UPDATE "mattermost_agent_run" SET "answered_at" = now() WHERE "run_id" IN (SELECT "id" FROM "agent_run" WHERE "status" <> 'pending');
