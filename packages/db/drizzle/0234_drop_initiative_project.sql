-- An initiative belongs to its workspace and is led by a team (team_id), set by 0233.
ALTER TABLE "initiative" DROP CONSTRAINT "initiative_project_id_project_id_fk";
--> statement-breakpoint
DROP INDEX "initiative_project_idx";--> statement-breakpoint
ALTER TABLE "initiative" DROP COLUMN "project_id";