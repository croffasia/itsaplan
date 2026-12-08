CREATE TABLE "http_tool" (
	"id" serial PRIMARY KEY NOT NULL,
	"team_id" integer NOT NULL,
	"agent_tool_id" integer NOT NULL,
	"name" text NOT NULL,
	"label" text NOT NULL,
	"description" text NOT NULL,
	"method" text NOT NULL,
	"path" text NOT NULL,
	"params" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "http_tool_agent_tool_id_unique" UNIQUE("agent_tool_id"),
	CONSTRAINT "http_tool_team_name_uq" UNIQUE("team_id","name"),
	CONSTRAINT "http_tool_method_check" CHECK ("http_tool"."method" IN ('GET', 'POST', 'PUT', 'PATCH', 'DELETE'))
);
--> statement-breakpoint
ALTER TABLE "http_tool" ADD CONSTRAINT "http_tool_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "http_tool" ADD CONSTRAINT "http_tool_agent_tool_id_agent_tool_id_fk" FOREIGN KEY ("agent_tool_id") REFERENCES "public"."agent_tool"("id") ON DELETE cascade ON UPDATE no action;