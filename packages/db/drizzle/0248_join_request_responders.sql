ALTER TABLE "workspace" ADD COLUMN "join_request_responders" text DEFAULT 'owner' NOT NULL;--> statement-breakpoint
ALTER TABLE "workspace_manager" ADD COLUMN "answers_join_requests" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "workspace" ADD CONSTRAINT "workspace_join_request_responders_check" CHECK ("workspace"."join_request_responders" IN ('owner', 'managers', 'chosen'));--> statement-breakpoint

-- An answer also moves the inbox of everyone told about the request, so a card another responder
-- has open shows the answer. Their markers are taken in user order.
CREATE OR REPLACE FUNCTION rev_join_request() RETURNS trigger AS $$
DECLARE
  r workspace_join_request%ROWTYPE;
  recipient text;
BEGIN
  IF TG_OP = 'DELETE' THEN r := OLD; ELSE r := NEW; END IF;
  PERFORM bump_rev('join-requests:' || r.user_id, NULL);
  IF TG_OP = 'UPDATE' THEN
    FOR recipient IN
      SELECT DISTINCT user_id FROM notification WHERE join_request_id = r.id ORDER BY user_id
    LOOP
      PERFORM bump_rev('workspace-inbox:' || r.workspace_id || ':' || recipient, NULL);
    END LOOP;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
