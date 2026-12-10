CREATE TABLE "mattermost_agent_bot" (
	"id" serial PRIMARY KEY NOT NULL,
	"workspace_id" integer NOT NULL,
	"agent_id" integer NOT NULL,
	"server_url" text NOT NULL,
	"bot_user_id" text NOT NULL,
	"bot_username" text NOT NULL,
	"ciphertext" text NOT NULL,
	"iv" text NOT NULL,
	"auth_tag" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mattermost_agent_bot_workspace_agent" UNIQUE("workspace_id","agent_id")
);
--> statement-breakpoint
CREATE TABLE "mattermost_agent_run" (
	"run_id" integer PRIMARY KEY NOT NULL,
	"bot_id" integer NOT NULL,
	"channel_id" text NOT NULL,
	"root_post_id" text NOT NULL,
	"reply_post_id" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mattermost_thread_project" (
	"bot_id" integer NOT NULL,
	"root_post_id" text NOT NULL,
	"project_id" integer,
	CONSTRAINT "mattermost_thread_project_bot_root" UNIQUE("bot_id","root_post_id")
);
--> statement-breakpoint
ALTER TABLE "agent_run" DROP CONSTRAINT "agent_run_trigger_check";--> statement-breakpoint
ALTER TABLE "mattermost_agent_bot" ADD CONSTRAINT "mattermost_agent_bot_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mattermost_agent_bot" ADD CONSTRAINT "mattermost_agent_bot_agent_id_ai_agent_id_fk" FOREIGN KEY ("agent_id") REFERENCES "public"."ai_agent"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mattermost_agent_run" ADD CONSTRAINT "mattermost_agent_run_run_id_agent_run_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."agent_run"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mattermost_agent_run" ADD CONSTRAINT "mattermost_agent_run_bot_id_mattermost_agent_bot_id_fk" FOREIGN KEY ("bot_id") REFERENCES "public"."mattermost_agent_bot"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mattermost_thread_project" ADD CONSTRAINT "mattermost_thread_project_bot_id_mattermost_agent_bot_id_fk" FOREIGN KEY ("bot_id") REFERENCES "public"."mattermost_agent_bot"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mattermost_thread_project" ADD CONSTRAINT "mattermost_thread_project_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_run" ADD CONSTRAINT "agent_run_trigger_check" CHECK ("agent_run"."trigger" IN ('mention', 'delegation', 'field', 'schedule', 'manual', 'status', 'event', 'api', 'chat_channel'));