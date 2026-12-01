CREATE TABLE "issue_field_member" (
	"issue_id" integer NOT NULL,
	"field_id" integer NOT NULL,
	"user_id" text NOT NULL,
	CONSTRAINT "issue_field_member_issue_id_field_id_user_id_pk" PRIMARY KEY("issue_id","field_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "custom_field" DROP CONSTRAINT "custom_field_field_type_check";--> statement-breakpoint
ALTER TABLE "custom_field" DROP CONSTRAINT "custom_field_member_scope_check";--> statement-breakpoint
ALTER TABLE "issue_field_member" ADD CONSTRAINT "issue_field_member_issue_id_issue_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issue_field_member" ADD CONSTRAINT "issue_field_member_field_id_custom_field_id_fk" FOREIGN KEY ("field_id") REFERENCES "public"."custom_field"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issue_field_member" ADD CONSTRAINT "issue_field_member_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "custom_field" ADD CONSTRAINT "custom_field_field_type_check" CHECK ("custom_field"."field_type" IN ('text', 'markdown', 'url', 'number', 'boolean', 'date', 'datetime', 'datetime_range', 'select', 'multi_select', 'member', 'multi_member'));--> statement-breakpoint
ALTER TABLE "custom_field" ADD CONSTRAINT "custom_field_member_scope_check" CHECK (("custom_field"."field_type" IN ('member', 'multi_member')) = ("custom_field"."member_scope" IS NOT NULL) AND ("custom_field"."member_scope" IS NULL OR "custom_field"."member_scope" IN ('all', 'humans', 'agents')));--> statement-breakpoint
CREATE TRIGGER issue_field_member_rev AFTER INSERT OR UPDATE OR DELETE ON issue_field_member
  FOR EACH ROW EXECUTE FUNCTION rev_issue_child('issue_id', 'board');