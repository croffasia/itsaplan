ALTER TABLE "notification" DROP CONSTRAINT "notification_type_check";--> statement-breakpoint
ALTER TABLE "notification" DROP CONSTRAINT "notification_target_check";--> statement-breakpoint
ALTER TABLE "notification" ADD COLUMN "extension_id" integer;--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_type_check" CHECK (("notification"."type" IN ('assigned', 'mentioned', 'commented', 'state_changed', 'reacted', 'join_request')) = ("notification"."extension_id" IS NULL));--> statement-breakpoint
ALTER TABLE "notification" ADD CONSTRAINT "notification_target_check" CHECK (num_nonnulls("notification"."issue_id", "notification"."document_id", "notification"."initiative_id", "notification"."join_request_id", "notification"."extension_id") = 1);