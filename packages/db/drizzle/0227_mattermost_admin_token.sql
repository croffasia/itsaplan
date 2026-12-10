ALTER TABLE "workspace_mattermost" ADD COLUMN "admin_username" text;--> statement-breakpoint
ALTER TABLE "workspace_mattermost" ADD COLUMN "admin_ciphertext" text;--> statement-breakpoint
ALTER TABLE "workspace_mattermost" ADD COLUMN "admin_iv" text;--> statement-breakpoint
ALTER TABLE "workspace_mattermost" ADD COLUMN "admin_auth_tag" text;