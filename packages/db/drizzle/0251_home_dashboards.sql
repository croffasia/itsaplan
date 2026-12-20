CREATE TABLE "home_dashboard" (
	"id" serial PRIMARY KEY NOT NULL,
	"workspace_id" integer NOT NULL,
	"name" text NOT NULL,
	"layout" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"position" double precision DEFAULT 0 NOT NULL,
	"is_private" boolean DEFAULT false NOT NULL,
	"owner_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "home_dashboard_private_owner_check" CHECK ("home_dashboard"."is_private" = ("home_dashboard"."owner_user_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "home_dashboard_project" (
	"dashboard_id" integer NOT NULL,
	"project_id" integer NOT NULL,
	CONSTRAINT "home_dashboard_project_dashboard_id_project_id_pk" PRIMARY KEY("dashboard_id","project_id")
);
--> statement-breakpoint
CREATE TABLE "home_dashboard_team" (
	"dashboard_id" integer NOT NULL,
	"team_id" integer NOT NULL,
	CONSTRAINT "home_dashboard_team_dashboard_id_team_id_pk" PRIMARY KEY("dashboard_id","team_id")
);
--> statement-breakpoint
ALTER TABLE "home_dashboard" ADD CONSTRAINT "home_dashboard_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "home_dashboard" ADD CONSTRAINT "home_dashboard_owner_user_id_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "home_dashboard_project" ADD CONSTRAINT "home_dashboard_project_dashboard_id_home_dashboard_id_fk" FOREIGN KEY ("dashboard_id") REFERENCES "public"."home_dashboard"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "home_dashboard_project" ADD CONSTRAINT "home_dashboard_project_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "home_dashboard_team" ADD CONSTRAINT "home_dashboard_team_dashboard_id_home_dashboard_id_fk" FOREIGN KEY ("dashboard_id") REFERENCES "public"."home_dashboard"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "home_dashboard_team" ADD CONSTRAINT "home_dashboard_team_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "home_dashboard_workspace_idx" ON "home_dashboard" USING btree ("workspace_id","position");--> statement-breakpoint
CREATE INDEX "home_dashboard_owner_idx" ON "home_dashboard" USING btree ("owner_user_id");--> statement-breakpoint
CREATE INDEX "home_dashboard_project_project_idx" ON "home_dashboard_project" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "home_dashboard_team_team_idx" ON "home_dashboard_team" USING btree ("team_id");