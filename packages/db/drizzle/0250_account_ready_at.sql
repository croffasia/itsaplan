ALTER TABLE "user" ADD COLUMN "ready_at" timestamp;--> statement-breakpoint
-- The accounts made before the column were set up when they were made: a later confirmation or
-- profile change does not put them into a team.
UPDATE "user" SET "ready_at" = "created_at";
