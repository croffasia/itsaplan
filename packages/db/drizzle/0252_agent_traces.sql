CREATE TABLE "agent_trace" (
	"id" text PRIMARY KEY NOT NULL,
	"team_id" integer NOT NULL,
	"agent_id" integer NOT NULL,
	"project_id" integer,
	"project_ids" integer[] DEFAULT '{}'::int[] NOT NULL,
	"run_id" integer,
	"trigger" text,
	"issue_id" integer,
	"schedule_id" integer,
	"user_id" text,
	"counted" boolean DEFAULT true NOT NULL,
	"started_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agent_trace_span" (
	"trace_id" text NOT NULL,
	"span_id" text NOT NULL,
	"parent_span_id" text,
	"type" text NOT NULL,
	"name" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"input" jsonb,
	"output" jsonb,
	"error" jsonb,
	"attributes" jsonb,
	"provider" text,
	"model" text,
	"input_tokens" integer,
	"output_tokens" integer,
	"cache_read_tokens" integer,
	"cache_write_tokens" integer,
	CONSTRAINT "agent_trace_span_trace_id_span_id_pk" PRIMARY KEY("trace_id","span_id")
);
--> statement-breakpoint
ALTER TABLE "agent_trace" ADD CONSTRAINT "agent_trace_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_trace_span" ADD CONSTRAINT "agent_trace_span_trace_id_agent_trace_id_fk" FOREIGN KEY ("trace_id") REFERENCES "public"."agent_trace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_trace_team_started_idx" ON "agent_trace" USING btree ("team_id","started_at");--> statement-breakpoint
CREATE INDEX "agent_trace_agent_started_idx" ON "agent_trace" USING btree ("agent_id","started_at");--> statement-breakpoint
CREATE INDEX "agent_trace_run_idx" ON "agent_trace" USING btree ("run_id") WHERE "agent_trace"."run_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "agent_trace_started_idx" ON "agent_trace" USING btree ("started_at");--> statement-breakpoint
CREATE FUNCTION pg_temp.int_of(value text) RETURNS integer LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN value ~ '^[0-9]{1,9}$' THEN value::integer END
$$;
--> statement-breakpoint
-- The traces recorded before this migration are in Mastra's own table. Mastra's store
-- creates that table again on start, so it is not dropped. A trace that names no agent, or
-- a team that no longer exists, was never shown anywhere and is not copied.
DO $$
BEGIN
  IF to_regclass('public.mastra_ai_spans') IS NULL THEN
    RETURN;
  END IF;

  -- In a rolling upgrade the api of the version before still writes spans here. The lock
  -- holds those writes until the copy is done, so none is deleted below without a copy.
  LOCK TABLE mastra_ai_spans IN SHARE ROW EXCLUSIVE MODE;

  INSERT INTO "agent_trace" (
    "id", "team_id", "agent_id", "project_id", "project_ids", "run_id", "trigger",
    "issue_id", "schedule_id", "user_id", "started_at"
  )
  SELECT r."traceId",
         pg_temp.int_of(r.metadata->>'teamId'),
         pg_temp.int_of(r.metadata->>'agentId'),
         pg_temp.int_of(r.metadata->>'projectId'),
         CASE
           WHEN jsonb_typeof(r.metadata->'projectIds') = 'array'
             THEN ARRAY(SELECT pg_temp.int_of(id)
                          FROM jsonb_array_elements_text(r.metadata->'projectIds') id
                         WHERE pg_temp.int_of(id) IS NOT NULL)
           WHEN pg_temp.int_of(r.metadata->>'projectId') IS NOT NULL
             THEN ARRAY[pg_temp.int_of(r.metadata->>'projectId')]
           ELSE ARRAY[]::integer[]
         END,
         pg_temp.int_of(r.metadata->>'runId'),
         r.metadata->>'trigger',
         pg_temp.int_of(r.metadata->>'issueId'),
         pg_temp.int_of(r.metadata->>'scheduleId'),
         r.metadata->>'userId',
         coalesce(r."startedAtZ", r."startedAt" AT TIME ZONE 'UTC')
    FROM mastra_ai_spans r
   WHERE r."parentSpanId" IS NULL
     AND pg_temp.int_of(r.metadata->>'agentId') IS NOT NULL
     AND pg_temp.int_of(r.metadata->>'teamId') IN (SELECT "id" FROM "team")
  ON CONFLICT ("id") DO NOTHING;

  INSERT INTO "agent_trace_span" (
    "trace_id", "span_id", "parent_span_id", "type", "name", "started_at", "ended_at",
    "input", "output", "error", "attributes", "provider", "model", "input_tokens",
    "output_tokens", "cache_read_tokens", "cache_write_tokens"
  )
  SELECT s."traceId", s."spanId", s."parentSpanId", s."spanType", s.name,
         coalesce(s."startedAtZ", s."startedAt" AT TIME ZONE 'UTC'),
         coalesce(s."endedAtZ", s."endedAt" AT TIME ZONE 'UTC'),
         s.input, s.output, s.error, s.attributes,
         CASE WHEN s."spanType" = 'model_inference' THEN s.attributes->>'provider' END,
         CASE WHEN s."spanType" = 'model_inference' THEN s.attributes->>'model' END,
         CASE WHEN s."spanType" = 'model_inference'
           THEN pg_temp.int_of(s.attributes->'usage'->>'inputTokens') END,
         CASE WHEN s."spanType" = 'model_inference'
           THEN pg_temp.int_of(s.attributes->'usage'->>'outputTokens') END,
         CASE WHEN s."spanType" = 'model_inference'
           THEN pg_temp.int_of(s.attributes->'usage'->'inputDetails'->>'cacheRead') END,
         CASE WHEN s."spanType" = 'model_inference'
           THEN pg_temp.int_of(s.attributes->'usage'->'inputDetails'->>'cacheWrite') END
    FROM mastra_ai_spans s
    JOIN "agent_trace" t ON t."id" = s."traceId"
  ON CONFLICT ("trace_id", "span_id") DO NOTHING;

  -- A span copied while still open stays: the trace cleanup job copies its end once the
  -- api of the version before reports it, and the spans that api writes after this.
  DELETE FROM mastra_ai_spans s
   WHERE NOT EXISTS (
     SELECT 1 FROM "agent_trace_span" c
      WHERE c."trace_id" = s."traceId" AND c."span_id" = s."spanId" AND c."ended_at" IS NULL
   );
END $$;
