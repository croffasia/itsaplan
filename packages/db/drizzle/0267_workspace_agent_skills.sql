ALTER TABLE "agent_skill" ALTER COLUMN "team_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_skill" ADD COLUMN "workspace_id" integer;--> statement-breakpoint
ALTER TABLE "agent_skill" ADD CONSTRAINT "agent_skill_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_skill" ADD CONSTRAINT "agent_skill_workspace_id_name_unique" UNIQUE("workspace_id","name");--> statement-breakpoint
ALTER TABLE "agent_skill" ADD CONSTRAINT "agent_skill_owner_check" CHECK (num_nonnulls("agent_skill"."team_id", "agent_skill"."workspace_id") = 1);