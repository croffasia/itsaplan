# MCP tool results

A tool result has a text block and a `structuredContent` object.

- The text block holds the REST response body. For HTTP 204 it holds an empty string.
  [Compact results](#compact-results) and [Attachment urls](#attachment-urls) change the body.
- `structuredContent` holds the success envelope or the error envelope.
- With `/mcp?tools=all`, the `outputSchema` of each tool describes both envelopes.

A successful call of these tools returns no `structuredContent`:

- The image tools, see [Images](#images).
- The tools a team configures. Their result is JSON text.

An internal agent gets the body without the envelope. After a failed call it gets
`{ error: <body> }`, and after an empty body it gets `{ ok: true }`.

## Success envelope

```json
{
  "ok": true,
  "status": 200,
  "data": [{ "id": 12, "key": "ENG", "name": "Engineering" }]
}
```

- `data` holds the JSON response body: an object, an array or a single value.
- A response that is not JSON stays text.
- For HTTP 204 and for an empty body, `data` is `null`. A route that declares a string
  response keeps the empty string.
- A route sends a number or a boolean as text. If the declared response schema does not allow
  a string, `data` holds the decoded value. Otherwise `data` keeps the text, for example `"42"`.
- In the `outputSchema`, `data` follows the response schema that the route declares for that
  status. A status without a declared schema allows any `data`.

## Error envelope

A failed call sets `isError: true` and returns:

```json
{
  "ok": false,
  "status": 429,
  "error": {
    "code": "HTTP_429",
    "message": "Too many requests",
    "retryable": true,
    "retryAfterSeconds": 30
  }
}
```

- `status` is the HTTP status of the route.
- A call of an unknown tool returns 404.
- A call without `teamId` returns 400 when the API key does not identify one team.
- A tool that a team configures returns 502 when it fails.
- `code` is the error code that the API sends. Without one, `code` is `HTTP_` and the status.
- `message` is the error message that the API sends. Without one, it is the HTTP status text
  or `HTTP <status>`.
- `details` holds the JSON error body when the body has fields other than `error`, `message`
  and `code`. Examples are validation errors and limits.
- `retryable` is `true` only for a GET, HEAD or OPTIONS call that returns 408, 429, 500, 502,
  503 or 504. The server does not repeat a call.
- `retryAfterSeconds` is the `Retry-After` header in seconds, or `null`. A date in the header
  becomes the number of seconds from now, 0 or more.

## Compact results

The issue writes, the issue lists and the project list return the compact form by default. The
`view` argument selects `compact` or `full`. `full` returns the REST body.

| Tools                                                                          | Compact fields                                                                                                                                   |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `create_issue`, `update_issue`, `move_issue`, `archive_issue`, `restore_issue` | `id`, `identifier`, `columnId`, `assigneeUserId`, `updatedAt`, `movedByAutomation`                                                               |
| `list_issues`, `search_issues`                                                 | `id`, `identifier`, `title`, `columnId`, `parentId`, `assigneeUserId`, `labelIds`, `cycleId`, `initiativeId`, `priority`, `snippet`              |
| `list_issues_all_projects`, `search_issues_all_projects`                       | The fields of `list_issues`, and `projectRef`                                                                                                    |
| `list_projects`                                                                | `id`, `key`, `ref`, `name`, `description`, `teamId`, `teamName`, `role`, `lastActivityAt`, `isFavorite`, `isHidden`, `archivedAt`, `permissions` |

- A field with the value `null` or an empty list is not in the result.
- `permissions` of `list_projects` is in the result only if the call sets `permissions` to `true`.
- `projectRef`, and `ref` of `list_projects`, is the value that the project tools take as
  `projectKey`.
- The `outputSchema` allows the compact form and the full form.

## Paging project issues

1. Call `list_issues` with `{"projectKey":"ENG","sort":"created","limit":50}`.
2. If the page has 50 issues and the last issue has `id: 42`, call `list_issues` with
   `{"projectKey":"ENG","sort":"created","limit":50,"startingAfter":42}`.
3. Keep the same filters and sort. Stop when a page has fewer than 50 issues, including an empty page.

Omit `startingAfter` for the first page. `0`, `""` and `null` also mean no cursor.
The API returns 400 if the cursor issue is missing or no longer matches the request. Changes to
issues between calls can change the order and which issues appear.

## Attachment urls

- A result gives an issue or initiative attachment as a url on the public API origin,
  `API_URL`.
- When `requireAttachmentAuth` is on in storage settings, downloading an issue or initiative
  attachment url requires an API key or session with read access to its project or initiative.
- In the arguments of a call, the server changes these urls back to the stored `/media/...`
  paths.
- An argument that is only a url does not change.
- The path of a document asset does not change. The file needs a session.

## Images

`view_attachment`, `view_document_asset`, `view_issue_images` and `view_initiative_images`
return images as `image` content blocks. The formats are PNG, JPEG, GIF and WebP.

| Limit               | Value |
| ------------------- | ----- |
| Size of one image   | 5 MB  |
| Images in one call  | 8     |
| Total size per call | 10 MB |

- A text block comes before the images: `{ images: [{ id, filename, contentType }], others: [...] }`.
- `images` names the image blocks in the same order.
- `others` lists each attachment that the call does not return as an image, with its url.
- `view_attachment` and `view_document_asset` also read the file they open. Its entry in
  `others` has `text` for a PDF or a text file, and `table` for a spreadsheet or a document.
- These tools have no `outputSchema`.
- An internal agent gets the images as image parts of the tool result.

## Project activity for internal agents

An internal agent gets `get_project_activity` with long text values cut to their first 1000
UTF-16 code units. The cut applies to:

- comment bodies
- `payload.subject.value`, `payload.from.value` and `payload.to.value`

Each event with a cut value has `truncatedFields: [{ field, originalLength }]`. `field` is the
path of the value, and `originalLength` counts UTF-16 code units. `list_issue_activity` gives
the full text of each entry, and `get_issue` gives the current description.

## Catalog mode

These rules apply to `/mcp` without `?tools=all`, see
[Coding agent setup](runner.md#tool-list):

- No tool has an `outputSchema`.
- `execute_read`, `execute_write` and `execute_destructive` return the result of the tool
  they run.
- `discover` returns the success envelope with
  `data: { total, tools: [{ name, description, execute, annotations, inputSchema }] }`.
- `total` counts all matches. `tools` holds the best matches, up to `limit`, 5 by default.
- When no tool matches, or a word of the query is in no tool, `data` also has `unmatched`
  and `resources`.
- `unmatched` lists the words that are in no tool. `resources` lists the words that the tools
  are named after, with the number of tools for each word.
- A call of a tool through the execute tool of a different tier returns the error envelope
  with status 400.
