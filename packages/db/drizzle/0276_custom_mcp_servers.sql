CREATE TABLE "mcp_server_tool" (
	"id" serial PRIMARY KEY NOT NULL,
	"credential_id" integer NOT NULL,
	"tool_name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"input_schema" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"discovered_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mcp_server_tool_credential_id_tool_name_unique" UNIQUE("credential_id","tool_name")
);
--> statement-breakpoint
ALTER TABLE "agent_approval" ADD COLUMN "tool_definition_hash" text;--> statement-breakpoint
ALTER TABLE "agent_tool" ADD COLUMN "definition_hash" text;--> statement-breakpoint
ALTER TABLE "agent_tool" ADD COLUMN "approved_definition" jsonb;--> statement-breakpoint
ALTER TABLE "mcp_server_tool" ADD CONSTRAINT "mcp_server_tool_credential_id_integration_credential_id_fk" FOREIGN KEY ("credential_id") REFERENCES "public"."integration_credential"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mcp_server_tool_credential_idx" ON "mcp_server_tool" USING btree ("credential_id");