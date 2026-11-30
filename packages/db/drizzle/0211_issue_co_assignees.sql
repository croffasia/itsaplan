CREATE TABLE "issue_co_assignee" (
	"issue_id" integer NOT NULL,
	"user_id" text NOT NULL,
	CONSTRAINT "issue_co_assignee_issue_id_user_id_pk" PRIMARY KEY("issue_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "issue_co_assignee" ADD CONSTRAINT "issue_co_assignee_issue_id_issue_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issue_co_assignee" ADD CONSTRAINT "issue_co_assignee_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;