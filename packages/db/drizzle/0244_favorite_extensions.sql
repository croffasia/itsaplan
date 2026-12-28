ALTER TABLE "favorite" DROP CONSTRAINT "favorite_target_check";--> statement-breakpoint
ALTER TABLE "favorite" ADD COLUMN "extension_kind" text;--> statement-breakpoint
ALTER TABLE "favorite" ADD COLUMN "extension_id" integer;--> statement-breakpoint
CREATE UNIQUE INDEX "favorite_extension_idx" ON "favorite" USING btree ("extension_kind","extension_id","user_id");--> statement-breakpoint
ALTER TABLE "favorite" ADD CONSTRAINT "favorite_target_check" CHECK (num_nonnulls("favorite"."issue_id", "favorite"."board_id", "favorite"."initiative_id", "favorite"."view_id", "favorite"."document_id", "favorite"."extension_id") = 1 and ("favorite"."extension_kind" is null) = ("favorite"."extension_id" is null));