CREATE TABLE "favorite" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"workspace_id" integer NOT NULL,
	"folder_id" integer,
	"issue_id" integer,
	"board_id" integer,
	"initiative_id" integer,
	"view_id" integer,
	"document_id" integer,
	"position" double precision NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "favorite_target_check" CHECK (num_nonnulls("favorite"."issue_id", "favorite"."board_id", "favorite"."initiative_id", "favorite"."view_id", "favorite"."document_id") = 1)
);
--> statement-breakpoint
CREATE TABLE "favorite_folder" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"workspace_id" integer NOT NULL,
	"name" text NOT NULL,
	"position" double precision NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "favorite" ADD CONSTRAINT "favorite_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "favorite" ADD CONSTRAINT "favorite_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "favorite" ADD CONSTRAINT "favorite_folder_id_favorite_folder_id_fk" FOREIGN KEY ("folder_id") REFERENCES "public"."favorite_folder"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "favorite" ADD CONSTRAINT "favorite_issue_id_issue_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "favorite" ADD CONSTRAINT "favorite_board_id_board_id_fk" FOREIGN KEY ("board_id") REFERENCES "public"."board"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "favorite" ADD CONSTRAINT "favorite_initiative_id_initiative_id_fk" FOREIGN KEY ("initiative_id") REFERENCES "public"."initiative"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "favorite" ADD CONSTRAINT "favorite_view_id_project_view_id_fk" FOREIGN KEY ("view_id") REFERENCES "public"."project_view"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "favorite" ADD CONSTRAINT "favorite_document_id_project_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."project_document"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "favorite_folder" ADD CONSTRAINT "favorite_folder_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "favorite_folder" ADD CONSTRAINT "favorite_folder_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "favorite_user_idx" ON "favorite" USING btree ("user_id","workspace_id");--> statement-breakpoint
CREATE UNIQUE INDEX "favorite_issue_idx" ON "favorite" USING btree ("issue_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "favorite_board_idx" ON "favorite" USING btree ("board_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "favorite_initiative_idx" ON "favorite" USING btree ("initiative_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "favorite_view_idx" ON "favorite" USING btree ("view_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "favorite_document_idx" ON "favorite" USING btree ("document_id","user_id");--> statement-breakpoint
CREATE INDEX "favorite_folder_user_idx" ON "favorite_folder" USING btree ("user_id","workspace_id");--> statement-breakpoint
-- The favorites kept until now in one table per kind, issues first in their order, then
-- boards, initiatives, saved views and Docs pages, each in its own list's order.
INSERT INTO "favorite" ("user_id", "workspace_id", "issue_id", "board_id", "initiative_id", "view_id", "document_id", "position", "created_at")
SELECT "user_id", "workspace_id", "issue_id", "board_id", "initiative_id", "view_id", "document_id",
  row_number() OVER (PARTITION BY "user_id", "workspace_id" ORDER BY "kind", "rank", "target") - 1,
  "created_at"
FROM (
  SELECT f."user_id", t."workspace_id", f."issue_id", NULL::integer AS "board_id",
    NULL::integer AS "initiative_id", NULL::integer AS "view_id", NULL::integer AS "document_id",
    1 AS "kind", f."position"::double precision AS "rank", f."issue_id" AS "target", f."created_at"
  FROM "issue_favorite" f
  JOIN "issue" i ON i."id" = f."issue_id"
  JOIN "project" p ON p."id" = i."project_id"
  JOIN "team" t ON t."id" = p."team_id"
  UNION ALL
  SELECT f."user_id", b."workspace_id", NULL, f."board_id", NULL, NULL, NULL, 2, b."position", f."board_id", now()
  FROM "board_favorite" f
  JOIN "board" b ON b."id" = f."board_id"
  UNION ALL
  SELECT f."user_id", i."workspace_id", NULL, NULL, f."initiative_id", NULL, NULL, 3, i."position", f."initiative_id", now()
  FROM "initiative_favorite" f
  JOIN "initiative" i ON i."id" = f."initiative_id"
  UNION ALL
  SELECT f."user_id", t."workspace_id", NULL, NULL, NULL, f."view_id", NULL, 4, v."position", f."view_id", now()
  FROM "project_view_favorite" f
  JOIN "project_view" v ON v."id" = f."view_id"
  JOIN "project" p ON p."id" = v."project_id"
  JOIN "team" t ON t."id" = p."team_id"
  UNION ALL
  SELECT f."user_id", d."workspace_id", NULL, NULL, NULL, NULL, f."document_id", 5, 0, f."document_id", f."updated_at"
  FROM "project_document_preference" f
  JOIN "project_document" d ON d."id" = f."document_id"
  WHERE f."is_favorite"
) AS "old";
