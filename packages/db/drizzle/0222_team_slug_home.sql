-- The web app serves its home page at /home, so a team may not use the slug. A team that
-- has it is addressed by its id until its owner picks another slug.
UPDATE "team" SET "slug" = NULL WHERE "slug" = 'home';
