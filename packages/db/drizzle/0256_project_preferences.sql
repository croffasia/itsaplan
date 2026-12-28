CREATE TABLE "project_preference" (
	"project_id" integer NOT NULL,
	"user_id" text NOT NULL,
	"is_favorite" boolean DEFAULT false NOT NULL,
	"is_hidden" boolean DEFAULT false NOT NULL,
	CONSTRAINT "project_preference_project_id_user_id_pk" PRIMARY KEY("project_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "project_preference" ADD CONSTRAINT "project_preference_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_preference" ADD CONSTRAINT "project_preference_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
INSERT INTO "project_preference" ("project_id", "user_id", "is_favorite", "is_hidden")
SELECT "project_id", "user_id", "is_favorite", "is_hidden" FROM "project_member"
WHERE "is_favorite" OR "is_hidden";--> statement-breakpoint
ALTER TABLE "project_member" DROP COLUMN "is_favorite";--> statement-breakpoint
ALTER TABLE "project_member" DROP COLUMN "is_hidden";