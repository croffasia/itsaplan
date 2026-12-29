# The revision engine

Two people have the same board open. One of them drags a card to another column. The other one
sees it move a few seconds later, without touching anything.

That is what this engine does. Every screen that has to stay current watches a **scope**, the
engine keeps a counter per scope, and the screen refetches its data when its counter changes.

## Walking through one change

Say someone renames issue 450, which lives in project 12.

1. The API updates the row. A trigger on the `issue` table runs and increments two counters in
   the `revision` table: `board:12` and `issue:450`.
2. Meanwhile every open tab asks the API, every 8 seconds, for the counters it cares about:

   ```
   GET /sync/rev?scopes=board:12,issue:450,inbox:12
   { "revs": { "board:12": "38", "issue:450": "13", "inbox:12": "5" } }
   ```

3. A tab showing the board had `board:12` at `37`, now reads `38`, and refetches the board
   issues. A tab with issue 450 open refetches the issue and its comments. A tab looking at a
   different project asked for none of this and refetches nothing.

The counter has no meaning beyond "different from last time". Clients compare it for equality
and never do arithmetic on it, so gaps in the numbers are harmless.

For each project whose issues the caller can read, the board and work items responses include
`boardRev`. The API reads the counter before the issues. The tab compares the revision on
the displayed cards with each poll, including the first. An edit during the load can cause
one extra read.

## Scopes

| Scope                        | Watched by                    | Moves when                                                        |
| ---------------------------- | ----------------------------- | ----------------------------------------------------------------- |
| `board:<projectId>`          | the work items board          | any issue, attachment, label, relation, checklist, worklog or cycle in the project changes, or an initiative that holds its issues |
| `documents:<projectId>`      | the Docs pages                | a page of the project, its comments or files change               |
| `teamDocuments:<teamId>`     | the Docs pages of a team      | a page of the team, its comments or files change                  |
| `workspaceDocuments:<workspaceId>` | the Docs pages of a workspace | a page of the workspace, its comments or files change       |
| `issue:<issueId>`            | the issue screen              | the issue, its comments, checklists, worklogs, attachments or field values change |
| `initiative:<initiativeId>`  | the initiative screen         | the initiative, an issue in it, a comment on either, or a reaction to such a comment changes |
| `agentRuns:<projectId>`      | the header's count of running runs | any agent run of the project is written, or the steps of such a run are recorded |
| `runnerQueue:1`              | the run list, the issue's run panel, the agent's run history, the trace views, the header's count while a run works, a delegate's avatar on a board | a run of a project the user's run list covers is written or its steps are recorded, a lease runs out, or a runner goes online or offline |
| `inbox:<projectId>:<userId>` | the inbox                     | that user gets a notification, reads one, or deletes one          |
| `inbox:all`                  | the app icon badge, desktop notifications, the home page, the inbox of all projects | any `inbox:<projectId>:<userId>` of a project the user can read moves, or such a project is gained or lost, or the user's inbox of notifications without a project moves |
| `joinRequests:1`             | the start screen of an account in no team | one of the user's requests to join a workspace is filed, answered or deleted |

Comments deliberately do not move the board: the board does not show them, so refetching it
would be wasted work.

`agentRuns:12` reads the row `runner-queue:12`, `teamDocuments:3` the row `team-documents:3` and
`workspaceDocuments:2` the row `workspace-documents:2`. `runnerQueue:1` belongs to the session
user and has no row of its own: the API combines the `runner-queue:` rows of the projects the
user's run list covers with the leases and runners that change by time alone. A run write does
not move the issue scope, so the issue's run panel watches `runnerQueue:1` as well.

The inbox is the one scope that belongs to a person rather than an entity. Clients ask for
`inbox:12` and the API fills in the session user, so one person can never watch another's inbox.
`joinRequests:1` reads the session user's row `join-requests:<userId>` the same way.

`inbox:all` has no row of its own. The API reads the session user's inbox row of every project
they can read, and their `workspace-inbox:<workspaceId>:<userId>` rows. Those hold the
notifications without a project: pages of teams and workspaces, initiatives and requests to
join. It answers with the list of `<projectId>=<rev>` and `w<workspaceId>=<rev>` pairs, so the
badge watches one scope however many projects the user sees. A sum of the counters would be
shorter, but it can come back to an earlier value when a project is lost while another inbox
moves.

## Where the code lives

| File                                   | What it holds                                            |
| -------------------------------------- | -------------------------------------------------------- |
| `packages/db/drizzle/0070_*.sql` and later migrations | `bump_rev`, the trigger functions, and their triggers |
| `apps/api/src/modules/sync/service.ts` | the scope names and the read queries                     |
| `apps/api/src/modules/sync/index.ts`   | `GET /sync/rev`                                          |
| `apps/web/src/context/syncContext.tsx` | the one poll every screen shares                         |
| `apps/web/src/hooks/useLiveRefresh.ts` | what a screen calls                                      |
| `apps/web/src/utils/revScopes.ts`      | the scope names on the client                            |

The triggers write the counters, so a write from the worker, the bot, an MCP tool or a
hand-typed `UPDATE` in psql moves the marker as surely as a write from the API. The API also
moves `runner-queue:<projectId>` itself when it records a run's steps or writes its trace spans.

## Using it in a screen

```ts
useLiveRefresh({
  scope: revScope.issue(issueId),
  targets: [qk.issue(issueId), qk.feed(issueId)],
});
```

That is the whole integration. No screen runs its own timer: `SyncProvider` collects the scopes
of everything currently mounted, asks for them in one request, and invalidates the targets of
the scopes that moved. The API takes at most 20 scopes per request; `getRevs` splits a longer
list into requests of 20 and merges the answers. The poll stops while nothing is registered.
While the tab sits in the background it covers only the scopes of watchers that pass
`background: true`, and stops when there are none. Desktop notifications pass it while they
are on, so a hidden tab still reads the inbox marker while its other screens stay paused.

## Reading the counters

The API reads, in one query, every requested scope whose row has a project. It keeps a row when
the caller is a member of that project, owns or manages its team, or reaches it through a
workspace role. Ask for any other project and no row comes back, so the answer is `"0"`, exactly
what a scope that has never changed returns. The caller's access decides the rest: each scope
kind names a resource (`work_items` for the board and an issue, `documents` for a project's Docs
pages), and a caller whose access may not read it gets the same `"0"`. The inbox names no
resource — it is the caller's own.

The rows of initiatives and of team and workspace Docs have no project, and each has a read of
its own. An initiative's marker answers whoever sees the initiative. A Docs space's marker
answers whoever reads that space.

A new scope of a project therefore needs a correct `project_id` on the row and the resource its
watchers must be allowed to read.

## Adding a table to an existing scope

One line in a migration. Say reactions on issues get their own table:

```sql
CREATE TRIGGER issue_reaction_rev AFTER INSERT OR UPDATE OR DELETE ON issue_reaction
  FOR EACH ROW EXECUTE FUNCTION rev_issue_child('issue_id', 'detail');
```

The first argument is the column holding the issue id. The second says who shows the change:
`board` if the board does, `detail` if only the issue screen does. The issue screen already
watches `issue:<id>`, so reactions start arriving with no client change at all.

A table that reaches its owner through another table needs its own function next to the ones in
the migration. `rev_checklist_item()` is the example to copy: it goes from
`issue_checklist_item` to `issue_checklist` to `issue`.

## Adding a new scope

A new kind of scope touches two more places: the entry in `scopeKind` in
`apps/api/src/modules/sync/service.ts`, which names it, makes the API accept it, and says which resource a
watcher must be allowed to read, and the mirror in `apps/web/src/utils/revScopes.ts`.
`packages/db/AGENTS.md` keeps the same recipe next to the schema.

An extension adds kinds of its own with `setScopeKinds` (`apps/api/src/modules/sync/service.ts`):
each names its key in `revision` and the resource its watchers must be allowed to read, as the
core's do, and its migration's triggers move the rows with `bump_rev` and the project id. Its
screens name the scope themselves; `revScopes.ts` holds the core's only.

## Four rules before you touch the triggers

**Take the scopes in one order everywhere: board, then issue, then initiative.** Opposite orders
deadlock. Two counters of the same kind — the initiatives an issue moved between — go in id
order, for the same reason. Inbox counters stand outside that order. Several of them go project
inboxes first, then workspace inboxes, each by id, then by user.

**`revision.project_id` has no foreign key on purpose.** Deleting a project cascades into its
issues, and each of those deletes inserts a counter row for a project on its way out — a foreign
key would abort the delete. A deferred constraint trigger on `project` removes the leftovers at
commit, after the cascades.

**A child trigger does nothing when its issue is already gone.** Its rows cascade away after the
issue and can no longer resolve a project; the issue's own delete already moved the board counter
and dropped `issue:<id>`.

**Bulk writes bump a counter many times, and that is fine.** Nobody reads the value, only the
change. Two triggers run once per statement:

- `document_comment` updates: every save of a page moves the anchors of its comments in one
  statement, many times a minute while someone types.
- `notification` writes: one statement tells, reads or deletes for several people. The trigger
  takes each inbox counter once, in the order above, so two such statements never deadlock.

## Why it works this way

**A counter, not a log of changes.** The client only needs to know that something changed.
Answering "what changed since revision X" would mean commit-ordering guarantees (`xid8` with
`pg_snapshot_xmin`), soft deletes, and patch application in the browser. The marker is opaque, so
that can still be added later.

**Triggers, not calls from the application.** A counter cannot be forgotten in a new code path,
and writes that never pass through the API still move it.

**Polling, not a push stream.** `NOTIFY` takes a lock on every commit that carries one, which
serializes all transactions on the instance; it stops working behind PgBouncer in transaction
pooling mode, and drops notifications on a broken connection, so a poll would be needed anyway.
One small request per tab every 8 seconds is cheap enough.
