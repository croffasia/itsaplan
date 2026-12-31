ALTER TABLE "git_managed_repository" DROP CONSTRAINT "git_managed_repository_connection_id_git_provider_connection_id_fk";
--> statement-breakpoint
ALTER TABLE "git_managed_repository" ALTER COLUMN "connection_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "git_managed_repository" ADD CONSTRAINT "git_managed_repository_connection_id_git_provider_connection_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."git_provider_connection"("id") ON DELETE set null ON UPDATE no action;