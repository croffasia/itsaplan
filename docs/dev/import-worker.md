# Source imports in the worker

`import-worker.ts` polls `import_job` for a due `pending` row (`import-store.ts`,
same claim-with-lease shape as `webhook_delivery`) and advances it by one bounded
chunk of work per tick — a large import interleaves across many ticks rather than
running to completion in one. It claims only a job of a source its build registered
(`importSourceNames`), so a worker of another build with other sources can share the
database: each job waits for a worker that reads it. While a tick runs, the worker renews
its claim every 40 seconds, so a second worker cannot claim the job. The claim of a worker
that stops expires within 120 seconds.

- `canonical.ts` — the source-independent shape an adapter produces
  (`CanonicalIssue`, `CanonicalState`, ...). Plain types, no logic. Besides the
  states, labels (with an optional group), cycles, custom fields of every type a
  project has, issues, checklists, comments, relations and attachments, a source
  may bring issue types, initiatives (with their own attachments) and time
  entries through the optional `SourceReader` methods, and an issue's estimate in
  points or minutes. Create makes or reuses each by name, joins an issue to its
  type and initiative, keeps a time entry only for an author matched with a
  project member, and turns on the project's estimate kinds and time log once an
  issue brings them.
- `inline-attachments.ts` — a file embedded in a description, a comment or a
  markdown custom field is written by a mapping as a link to
  `attachmentLink(<attachment source id>)`. Once the Attachments phase has stored
  an issue's or an initiative's files, it points those links at them; the link of a
  file that was not stored keeps its text.
- `reader.ts` — the `SourceReader` port a source adapter implements, and the
  `SourceRateLimitedError` an adapter throws when the source's rate limit is
  reached. Its `describeSource` names the board, team or project the job reads and
  the address that opens it in the source; Discover stores both on the job as it
  starts (`source_project_name`, `source_project_url`, an http(s) address only),
  and the job's card shows them. A reader reads a source's answer up to 64 MB; a
  larger answer fails the read.
- `import-sources.ts` — one entry per `import_job.source`: its credential and
  config types, how to build its reader, and its issue-key prefix for Rewrite. The
  reader gets the job's log (`ImportLog`) and writes a warning there for each
  piece of data it leaves out, with the reason. A
  new source needs an entry here and a `SourceReader` adapter; the phases do not
  change. It also needs a job type and routes in
  `apps/api/src/modules/import-export`, and a connect form with its strings and
  its mark (`Logo` of its `ImportSourceEntry`, shown on its job cards) in the web
  settings.
- `import-retry.ts` — what a failed tick does: a rate limit is waited out and
  does not count toward the attempt limit (the claim's bump is undone), any other
  error retries with backoff until `MAX_ATTEMPTS` in a row.
- `plane-adapter.ts` — the Plane implementation. HTTP against a Plane
  instance via `pinnedFetch`, using the credential decrypted from the job row
  (base URL, workspace slug, API key — never from env, since this has to work
  against any operator's self-hosted instance). `docs/dev/plane-import-source-notes.md`
  is the spec it follows for pagination, rate limiting, and Plane's actual wire
  shapes.
- `linear-adapter.ts` and `linear-mapping.ts` — the Linear implementation: its
  GraphQL API at the fixed `https://api.linear.app/graphql` with the job's
  personal API key, and the pure mapping from Linear's shapes. Issues in
  Linear's trash are left out. Files uploaded into Linear text are attachments;
  `resolveAttachmentDownload` follows `uploads.linear.app`'s redirects itself
  and sends the key to that host only. `docs/dev/linear-import.md` has the
  queries, limits and mapping.
- `trello-adapter.ts` and `trello-mapping.ts` — the Trello implementation: its
  REST API at the fixed `https://api.trello.com/1` with the job's API key and
  token, and the pure mapping from Trello's shapes. Lists become states, cards
  issues with their checklists and custom field values; the board's members
  reach the job already matched with project members' emails.
  `docs/dev/trello-import.md` has the requests, limits and mapping.
- `cross-reference.ts` — pure text matching for a source's own "KEY-123"-style
  issue identifier: no `@repo/db`, no network, unit-tested directly. What
  the Rewrite phase resolves into itsaplan's own issue ids.
- `import-store.ts` — all `@repo/db` access for imports: claiming due jobs,
  reading/writing a job's phase/cursor/status, the `import_record`
  source-id-to-local-id upsert, and creating the local rows (states, labels,
  cycles, custom fields, issues, checklists, comments, watchers, issue links)
  an import produces.
- `import-worker.ts` — the phase state machine. Discover snapshots every
  source id up front (`import_record` rows with no local id yet) before Create
  begins, rather than treating the source's own pagination cursor as the
  resumability anchor across the whole job — see the notes file's "Pagination"
  section for why. Create/Link/Rewrite resume from `import_record`'s own id,
  not the source's cursor. Link also gives every issue's parent link a second
  chance to resolve, the same way it already does for relations. Rewrite scans
  every created issue's description, comments and markdown custom fields for a
  mention of the source's own identifier and rewrites it to this project's, purely from
  already-local data — it makes no further requests to the source. An issue's
  mention of itself stays as written (the Linear footer relies on it), and so
  does an identifier in an HTTP or HTTPS URL. Each batch of rewrites commits
  together with its cursor so a retry cannot renumber the same reference twice.
  If a user edits the text before the write, the worker retries the current
  chunk with fresh text to preserve their edit. A worker can only advance the
  phase and cursor it claimed. A late Rewrite batch is discarded if another
  worker already advanced the job. Both Rewrite and Attachments scan only the
  comments mapped by the job, leaving local conversations alone.
  Create reads all pages of discovered states, labels and custom fields before
  assigning them to the first issue.
- Rewrite and Attachments go through the issues, then the initiatives.
- The Attachments phase re-lists each issue's attachments (metadata alone,
  captured during Create, is not reused — a download needs a fresh resolve of
  the two-hop, hour-lived URL right before it happens) and downloads the
  bytes it hasn't already created a local row for. Size and mime type are
  checked against the instance's own upload settings (`@repo/db`'s
  `getStorageSettings`/`mimeAllowed`) before the request; the project's
  storage quota (`@repo/db`'s `projectStoredBytes`, `@repo/storage`'s
  `putObject`/`attachmentObjectKey`) is checked before the upload and once
  more inside the same advisory lock (`lockAttachmentStorage`) an interactive
  upload takes, so the two never both pass a check that only one of them can
  actually fit. A download that answers anything but 2xx (an error page, a
  redirect) is refused before its body is read, and one that runs past the
  size limit is cut off there (`attachment-download.ts`): Linear reports no
  size, so that is its only size check. A rejected attachment
  (`AttachmentRejectedError`: size, type, quota, or a refusal from the file
  host) is skipped with a warning in the job's log. Any other error fails the tick, including an
  SSRF refusal (`UrlNotAllowedError`), a network error and a Plane resolve
  failure. The cursor is saved after the whole chunk, so the next tick repeats
  that chunk, and `MAX_ATTEMPTS` failed ticks in a row fail the job.

## The job's log

Each import job has a log that the people who run the import read on the job's card, and
copy from there. A line has a level (`info`, `warn` or `error`), its text in English and
a count.

- The api writes who created, paused, resumed or canceled the job.
- The worker writes each phase as it starts, what Discover found and what the job
  created at the end.
- The worker writes a warning for each piece of data the job leaves out: a file it
  rejected, a time entry whose author is not a project member, a cycle that no team
  cycle matches.
- A reader writes what its source did not let it read, and what it read but leaves out:
  a Plane cycle with no dates, a Plane relation kind with no match, a Linear sub-issue
  whose parent is outside the import, a Trello card a link points to that the token may
  not open.
- A read that fails stops the tick, and its warning names the request and the status the
  source answered.
- The worker writes a failed tick as a warning and a failed job as an error, with the
  error's text. For a failed database query that text is Postgres's message, without the
  query and its values. A rate limit is one `info` line.

The worker writes a tick's lines when the tick ends, a failed tick too. A line with the
same level and text as one the job has adds to that line's count. A line on the job as a
whole, such as data the source did not let a reader read, keeps a count of 1, however many
ticks write it. A line on one item, such as an issue's watchers the source refused, counts
each time. A job
keeps 1,000 lines. Past them, a line the job has still counts, and one more line says
that later lines were left out. A log that the worker cannot write leaves the import
running, with the error in the worker's output. The log is deleted with its job.
