# Project report

Open **Dashboards → Project report** in a project. Reading the report requires dashboard read
access. Export CSV downloads the visible rows with the same filters and project settings.

`GET /projects/:projectKey/analytics/management` accepts optional `from` and `to` dates
(`YYYY-MM-DD`, both inclusive, UTC) and an optional `initiativeId`. The response groups work by
person. Unassigned issues have a separate row. A person who only logged time also gets a row.

## How to read the numbers

- The report excludes archived and canceled issues. It includes issues created by the end of the
  period that are still open or whose latest closing was on or after its first day. An issue
  closed after the period counts as open for that period.
- The report uses current assignees, estimates, initiative membership and blocking links.
  Reopened issues count as open. Changing a column to completed can leave an issue without a
  recorded closing date. It counts toward current progress but has no on-time result.
- Progress divides completed work by all work in scope. The bars use issue counts, story points
  and estimated minutes. The latter two only count estimates that exist.
- An open issue is overdue if its due date precedes today or the end of the period, whichever
  comes first. An open issue counts once as blocked if a blocker in the project was open at
  the end of the period. Blockers can belong to other initiatives.
  On-time delivery divides issues closed by their due date by completed issues with both dates.
- Estimates belong to the current assignee. Each time entry belongs to its author and counts
  on the day worked, even if the issue closed earlier. Several people can log time on the same
  issue without counting its estimate twice.
- Selecting a member narrows the summary and the export. Their shares of completed issues and
  logged hours still use the totals for everyone in the selected period and initiative.

The CSV includes exact minutes and decimal hours. Percentages run from 0 to 100. An undefined
rate appears as a dash in the report and an empty cell in the CSV.
