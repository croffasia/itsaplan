ALTER TABLE "team" ADD COLUMN "previous_slug" text;--> statement-breakpoint
ALTER TABLE "workspace" ADD COLUMN "previous_slug" text;--> statement-breakpoint
ALTER TABLE "team" ADD CONSTRAINT "team_previous_slug_unique" UNIQUE("previous_slug");--> statement-breakpoint
ALTER TABLE "workspace" ADD CONSTRAINT "workspace_previous_slug_unique" UNIQUE("previous_slug");