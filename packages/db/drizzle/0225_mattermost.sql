CREATE TABLE "mattermost_channel_link" (
	"id" serial PRIMARY KEY NOT NULL,
	"workspace_id" integer NOT NULL,
	"project_id" integer NOT NULL,
	"channel_id" text NOT NULL,
	"channel_name" text NOT NULL,
	"events" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mattermost_channel_link_project_channel" UNIQUE("project_id","channel_id")
);
--> statement-breakpoint
CREATE TABLE "workspace_mattermost" (
	"workspace_id" integer PRIMARY KEY NOT NULL,
	"server_url" text NOT NULL,
	"bot_user_id" text NOT NULL,
	"bot_username" text NOT NULL,
	"ciphertext" text NOT NULL,
	"iv" text NOT NULL,
	"auth_tag" text NOT NULL,
	"match_by_email" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "mattermost_channel_link" ADD CONSTRAINT "mattermost_channel_link_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mattermost_channel_link" ADD CONSTRAINT "mattermost_channel_link_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_mattermost" ADD CONSTRAINT "workspace_mattermost_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mattermost_channel_link_workspace_idx" ON "mattermost_channel_link" USING btree ("workspace_id");