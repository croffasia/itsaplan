CREATE TABLE "board" (
	"id" serial PRIMARY KEY NOT NULL,
	"workspace_id" integer NOT NULL,
	"name" text NOT NULL,
	"icon" text,
	"filters" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"display" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"position" double precision DEFAULT 0 NOT NULL,
	"is_private" boolean DEFAULT false NOT NULL,
	"owner_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "board_private_owner_check" CHECK ("board"."is_private" = ("board"."owner_user_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "board_favorite" (
	"board_id" integer NOT NULL,
	"user_id" text NOT NULL,
	CONSTRAINT "board_favorite_board_id_user_id_pk" PRIMARY KEY("board_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "board_project" (
	"board_id" integer NOT NULL,
	"project_id" integer NOT NULL,
	CONSTRAINT "board_project_board_id_project_id_pk" PRIMARY KEY("board_id","project_id")
);
--> statement-breakpoint
CREATE TABLE "board_team" (
	"board_id" integer NOT NULL,
	"team_id" integer NOT NULL,
	CONSTRAINT "board_team_board_id_team_id_pk" PRIMARY KEY("board_id","team_id")
);
--> statement-breakpoint
ALTER TABLE "board" ADD CONSTRAINT "board_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board" ADD CONSTRAINT "board_owner_user_id_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_favorite" ADD CONSTRAINT "board_favorite_board_id_board_id_fk" FOREIGN KEY ("board_id") REFERENCES "public"."board"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_favorite" ADD CONSTRAINT "board_favorite_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_project" ADD CONSTRAINT "board_project_board_id_board_id_fk" FOREIGN KEY ("board_id") REFERENCES "public"."board"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_project" ADD CONSTRAINT "board_project_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_team" ADD CONSTRAINT "board_team_board_id_board_id_fk" FOREIGN KEY ("board_id") REFERENCES "public"."board"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "board_team" ADD CONSTRAINT "board_team_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "board_workspace_idx" ON "board" USING btree ("workspace_id","position");--> statement-breakpoint
CREATE INDEX "board_owner_idx" ON "board" USING btree ("owner_user_id");--> statement-breakpoint
CREATE INDEX "board_project_project_idx" ON "board_project" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "board_team_team_idx" ON "board_team" USING btree ("team_id");