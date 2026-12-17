ALTER TABLE "cycle" ALTER COLUMN "project_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "cycle" ADD COLUMN "team_id" integer;--> statement-breakpoint
ALTER TABLE "team" ADD COLUMN "team_cycles" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "cycle" ADD CONSTRAINT "cycle_team_id_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cycle_team_idx" ON "cycle" USING btree ("team_id","start_date");--> statement-breakpoint
ALTER TABLE "cycle" ADD CONSTRAINT "cycle_owner_check" CHECK (("cycle"."project_id" IS NULL) <> ("cycle"."team_id" IS NULL));--> statement-breakpoint

-- A team cycle shows on the board of every project of its team.
CREATE OR REPLACE FUNCTION rev_cycle() RETURNS trigger AS $$
DECLARE
  r cycle%ROWTYPE;
  p integer;
BEGIN
  IF TG_OP = 'DELETE' THEN r := OLD; ELSE r := NEW; END IF;
  IF r.project_id IS NOT NULL THEN
    PERFORM bump_rev('board:' || r.project_id, r.project_id);
  ELSE
    FOR p IN SELECT id FROM project WHERE team_id = r.team_id ORDER BY id LOOP
      PERFORM bump_rev('board:' || p, p);
    END LOOP;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
