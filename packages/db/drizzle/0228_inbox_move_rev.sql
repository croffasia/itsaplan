-- A notification that moves with its page to another project leaves one project's inbox and
-- joins another's, so both scopes move, in id order like rev_document.
CREATE OR REPLACE FUNCTION rev_inbox() RETURNS trigger AS $$
DECLARE
  r notification%ROWTYPE;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.project_id <> NEW.project_id THEN
    PERFORM bump_rev('inbox:' || least(OLD.project_id, NEW.project_id) || ':' || NEW.user_id, least(OLD.project_id, NEW.project_id));
    PERFORM bump_rev('inbox:' || greatest(OLD.project_id, NEW.project_id) || ':' || NEW.user_id, greatest(OLD.project_id, NEW.project_id));
    RETURN NULL;
  END IF;
  IF TG_OP = 'DELETE' THEN r := OLD; ELSE r := NEW; END IF;
  PERFORM bump_rev('inbox:' || r.project_id || ':' || r.user_id, r.project_id);
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
