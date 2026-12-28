CREATE TABLE "import_job_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"import_job_id" integer NOT NULL,
	"level" text NOT NULL,
	"message" text NOT NULL,
	"line_key" text NOT NULL,
	"count" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "import_job_log_level_check" CHECK ("import_job_log"."level" IN ('info', 'warn', 'error'))
);
--> statement-breakpoint
ALTER TABLE "import_job_log" ADD CONSTRAINT "import_job_log_import_job_id_import_job_id_fk" FOREIGN KEY ("import_job_id") REFERENCES "public"."import_job"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "import_job_log_job_key_uq" ON "import_job_log" USING btree ("import_job_id","line_key");