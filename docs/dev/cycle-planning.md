# Cycle planning

Open **Cycles → Cycle settings** in the project. For a team that shares cycles, open
**Home → Cycles → Cycle settings** and select the team.

## Automatic rollover

The default moves all unfinished issues at the end of the cycle. **Only selected statuses**
uses individual open columns in a project. A team uses Backlog, Unstarted and Started across
its projects because each project owns its columns. For example, a project can move work in
development and leave work in a QA column even when both columns use Started.

Turn rollover off to keep unfinished tasks in the original cycle. The job marks the cycle
processed even when it moves nothing. Turning rollover back on does not replay those cycles.
The job reads the policy when it starts processing a cycle. It rechecks each selected issue
at the write. A subsequent settings change applies to later runs.

Rollover uses the current active cycle, then the earliest upcoming one. If there is work to
move and no destination, it creates a cycle of the same length starting today. Cycle dates
still follow UTC. Finishing a cycle manually keeps the explicit transfer choice.

## Parallel cycles

Overlapping dates require opt-in. Each running cycle keeps its own issues, progress and
report. The default active cycle drives the project dashboard widget, the active-cycle
filter and issue creation under that filter. An explicit cycle ID selects that cycle.
With no active preference, the latest start wins, then the highest ID. This also applies
when the preferred cycle finishes or is deleted.

Resolve overlaps between active and upcoming cycles before turning the option off.
Completed cycles keep their history. Copying a project starts with the default settings
because cycles are not copied.

## API

GET and PUT use `/projects/:projectKey/cycle-settings` or `/teams/:teamId/cycle-settings`.
Reading requires cycle access. Project writes require cycle edit access and team writes
require the same management rights as changing the team cycle mode.

PUT replaces the settings. To guard against concurrent edits, include the settings returned
by GET in the optional `expected` field. A mismatch returns 409 and leaves the settings intact.
The settings dialog always sends the snapshot it opened with.

The initial value is

```json
{
  "parallel": false,
  "defaultCycleId": null,
  "rollover": "all",
  "columnIds": [],
  "states": []
}
```

Use `none` to disable rollover. For `selected`, supply either project `columnIds` or team
`states` (`backlog`, `unstarted`, `started`). Leave the other array empty. A non-null
`defaultCycleId` must be active and owned by this project or team with parallel cycles on.
Both running cycles have status `active`. In parallel mode their `current` flags distinguish
the selected cycle from the others.
