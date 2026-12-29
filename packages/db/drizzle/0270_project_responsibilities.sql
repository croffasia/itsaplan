CREATE TABLE "project_responsibility" (
	"project_id" integer PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"framework" text DEFAULT 'RACI' NOT NULL,
	"responsible" integer,
	"owner" integer,
	"consulted" integer,
	"informed" integer,
	CONSTRAINT "project_responsibility_framework_check" CHECK ("project_responsibility"."framework" IN ('RACI', 'ROCI'))
);
--> statement-breakpoint
ALTER TABLE "project_responsibility" ADD CONSTRAINT "project_responsibility_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_responsibility" ADD CONSTRAINT "project_responsibility_responsible_custom_field_id_fk" FOREIGN KEY ("responsible") REFERENCES "public"."custom_field"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_responsibility" ADD CONSTRAINT "project_responsibility_owner_custom_field_id_fk" FOREIGN KEY ("owner") REFERENCES "public"."custom_field"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_responsibility" ADD CONSTRAINT "project_responsibility_consulted_custom_field_id_fk" FOREIGN KEY ("consulted") REFERENCES "public"."custom_field"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_responsibility" ADD CONSTRAINT "project_responsibility_informed_custom_field_id_fk" FOREIGN KEY ("informed") REFERENCES "public"."custom_field"("id") ON DELETE set null ON UPDATE no action;
--> statement-breakpoint
CREATE FUNCTION rev_project_responsibility() RETURNS trigger AS $$
BEGIN
  PERFORM bump_rev('board:' || NEW.project_id, NEW.project_id);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER project_responsibility_rev AFTER INSERT OR UPDATE ON project_responsibility
  FOR EACH ROW EXECUTE FUNCTION rev_project_responsibility();
