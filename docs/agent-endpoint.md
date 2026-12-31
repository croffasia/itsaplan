# Agent endpoint

An external agent gets its tasks in one of two ways:

- A runner on your machine asks the instance for the tasks. See [Coding agent setup](runner.md).
- The instance sends the tasks to an endpoint that you run: an AWS Lambda function URL, an
  Azure Function, a Cloudflare Worker, or any other HTTPS server.

This page describes the endpoint.

The endpoint gets the same tasks as a runner: delegations, mentions, field and status
triggers, schedules, manual runs, tasks sent through the API, and chat messages. Each task
has the same prompt and system prompt. The endpoint sends the result through the same
routes as a runner.

## Set it up

1. Create an external agent. Copy its API key.
2. In the agent's Connection section, select Endpoint. Enter the URL and save.
3. Copy the signing secret below the URL.
4. Click Send test. The section shows the status code of the answer and the start of its
   body.

The URL must use HTTPS and resolve to a public address. To use a private host, add it to
`SSRF_ALLOWED_HOSTS` on the instance. That host must also use HTTPS.

When `NODE_ENV` on the instance is not `production` or `test`, the instance also accepts
`http://` and private addresses, for example `http://localhost:4000`. Use this to test a
local server before you deploy the function.

While the agent has a URL, the runner claim routes (`POST /agent-runs/claim`,
`POST /agent-chats/claim`) answer 409. To connect a runner again, clear the URL.

## Requests

The instance sends each task as one `POST` request with a JSON body and these headers:

| Header                 | Value                                    |
| ---------------------- | ---------------------------------------- |
| `Content-Type`         | `application/json`                       |
| `X-Itsaplan-Event`     | `agent.run`, `agent.chat` or `ping`      |
| `X-Itsaplan-Signature` | `t=<unix seconds>,v1=<hex HMAC-SHA256>`  |

The body of an `agent.run` request:

```json
{
  "event": "agent.run",
  "agent": { "id": 12, "username": "cloud-bot" },
  "apiUrl": "https://api.example.com",
  "run": {
    "id": 345,
    "trigger": "status",
    "prompt": "The task, framed with what started it",
    "systemPrompt": "The project, the people, and the agent's instructions",
    "attempts": 1,
    "traceEvents": true,
    "thinkingEvents": true,
    "usageEvents": true,
    "issueId": 678,
    "issueIdentifier": "MKT-42",
    "requester": { "userId": "u_123" },
    "sessionId": null
  }
}
```

`requester` is the person who asked for the run. For a run that another agent started, it is
the person who started the chain. It is `null` when nobody did, as in a scheduled run.

`sessionId` is set for a run that continues a conversation of the agent: a run on an issue, a
page or an initiative continues the agent's conversation on it. It is the session the result
of an earlier run of that conversation named, or its events named when that run was stopped.
Resume that session and send it the prompt; if a run that reached the agent fails without
recording a session, the next run starts a new session. Report the session the run worked in
with its result, so the next run of the conversation resumes it: up to 200 letters, digits,
`.`, `_`, `:` and `-`, starting with a letter or a digit.

`apiUrl` is the `API_URL` of the instance, or `null` if `API_URL` is not set. An
`agent.chat` request has `message` instead of `run`:

```json
{
  "id": 901,
  "threadId": "chat:12:...",
  "prompt": "The person's message, after the earlier turns",
  "systemPrompt": "The projects, the person, and the agent's instructions",
  "attempts": 1,
  "usageEvents": true,
  "sessionId": null
}
```

A `ping` request has only `event`, `agent` and `apiUrl`. Send test sends a `ping`.

### Verify the signature

The signature is an HMAC-SHA256 of `<t>.<raw body>`. The key is the signing secret.
Calculate it on the raw body, before you parse the JSON:

```js
import { createHmac, timingSafeEqual } from 'node:crypto';

function verify(secret, header, rawBody) {
  const { t, v1 } = Object.fromEntries(header.split(',').map((part) => part.split('=')));
  if (Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  const expected = createHmac('sha256', secret).update(`${t}.${rawBody}`).digest('hex');
  const given = Buffer.from(v1 ?? '');
  const wanted = Buffer.from(expected);
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}
```

Project webhooks use the same signature, with the secret of the webhook.

### Answer

The status code of the answer tells the instance what to do with the task:

- **2xx.** The endpoint accepted the task. The instance leases the task for the run lease
  (chat: the chat lease), 300 seconds by default. A heartbeat extends the lease. The result
  closes the task. If the lease ends before the result, the instance sends the task again.
  It sends a task at most 3 times by default. God mode sets these values under Background
  jobs.
- **Other status code, or a connection error.** The instance sends a run again after a
  delay. The first delay is up to 30 seconds. Each next delay is longer, up to 30 minutes.
  After the last attempt, the run fails. A chat message fails immediately, because a
  person waits for the answer.
- **No answer within the invocation timeout** (15 seconds by default). The instance
  treats the task as accepted and keeps it leased. Thus an endpoint that does the work
  before it answers does not get the same task again while the lease lasts.

The instance does not use the body of the answer. Only Send test shows it. The result of
a task comes only through the routes below.

### Send the result

Call the API at `apiUrl`. Put the agent's API key in the `x-api-key` header:

| Route                                    | Body                                                     |
| ---------------------------------------- | -------------------------------------------------------- |
| `POST /agent-runs/:runId/events`         | `{ "attempt", "offset", "events": [AG-UI events], "cliSessionId" }` |
| `POST /agent-runs/:runId/heartbeat`      | `{ "attempt" }`                                          |
| `POST /agent-runs/:runId/result`         | `{ "attempt", "status": "success" \| "failed", "output", "error", "usage", "sessionId" }` |
| `POST /agent-chats/:messageId/events`    | `{ "attempt", "offset", "events": [AG-UI events], "sessionId" }` |
| `POST /agent-chats/:messageId/heartbeat` | `{ "attempt" }`                                          |
| `POST /agent-chats/:messageId/result`    | `{ "attempt", "status": "success" \| "failed", "error", "usage" }` |

A chat answer is a sequence of AG-UI events. Send a `TEXT_MESSAGE_CONTENT` event with a
`delta` for each part of the text. Send the tool call events for each tool that the agent
uses. When the person stops the answer, the events and heartbeat routes of that answer return
`{ "canceled": true }`, and the result route answers 204. Then stop the work on that answer.

The events of a run are its steps. Send them while the run works:

- `attempt` is `run.attempts` of the task.
- `offset` is the number of events of this attempt sent before the request.
- One request carries up to 200 events.
- The arguments and the result of one tool call take up to 32,000 characters each, and one
  text delta up to 12,000. A longer one refuses the whole request.

In a chat answer, `attempt` and `offset` are optional:

- `attempt` is `message.attempts` of the task. After the instance sends the message again,
  a request with the earlier attempt gets 404.
- `offset` is the number of events of this attempt sent before the request. With it, a request
  sent again adds no copies. An `offset` past the events received gets 409.

Send the same `attempt` with the heartbeat and the result of a run. After the instance sends the
run again, a heartbeat or a result with the earlier attempt gets 404.

`usage` in the result of a run or a chat answer is `{ "inputTokens", "outputTokens" }` of the
last model call: the size of the context the run or the answer left.

`traceEvents`, `thinkingEvents` and `usageEvents` are `true` when the instance accepts the
events of a run, the reasoning events and the `usage` event. An instance that leaves out one of
the fields refuses a request that holds such an event.

Report each model call of the agent, in a run or a chat answer, with a `usage` event:

```json
{
  "type": "CUSTOM",
  "name": "usage",
  "timestamp": 1767225600000,
  "value": {
    "provider": "anthropic",
    "model": "claude-opus-5-5",
    "inputTokens": 12000,
    "outputTokens": 350,
    "cacheReadTokens": 11000,
    "cacheWriteTokens": 0
  }
}
```

- `inputTokens` counts every token the call read, the cached ones included.
- `provider`, `model` and the cache counts are optional. Leave out what the agent does not
  report.
- The instance prices the call when its price table has the `provider` and the `model`.
- The instance counts the call in AI usage only while its god mode setting Track external
  agents' cost is on.
- `timestamp` is optional on every event: the time the agent made the event, in milliseconds
  since 1970. Without it, the step gets the time the request arrived.

The agent reads and changes issues with the same key, through the REST API or the MCP
server at `<apiUrl>/mcp`. On its MCP calls in a run, send `run.id` in the `X-Itsaplan-Run-Id`
header. A run the agent then starts, such as by delegating an issue, works for the same person.
In a chat answer, send `chat-<message.id>`: a run the agent then starts works for the person in
the chat. Without the header, that run is the project's work.

## With the runner

With `listen`, `@itsaplan/runner` is the endpoint. It receives the tasks on a port and
runs them with a coding agent CLI, the same as when it polls. If the instance sends a newer
attempt while a task waits for a slot, the runner keeps its place and uses the newer attempt.
It ignores repeat deliveries while the task runs. See
[Receiving tasks on a port](https://github.com/croffasia/itsaplan/blob/main/packages/runner/README.md#receiving-tasks-on-a-port).

## Example: AWS Lambda

A Node.js handler for a Lambda function URL. Set `ITSAPLAN_API_KEY` and
`ITSAPLAN_SIGNING_SECRET` in the environment of the function:

```js
import { createHmac, timingSafeEqual } from 'node:crypto';

const api = (base, path, body = {}) =>
  fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'x-api-key': process.env.ITSAPLAN_API_KEY, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

export const handler = async (event) => {
  const raw = event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString() : event.body;
  const signature = event.headers['x-itsaplan-signature'] ?? '';
  if (!verify(process.env.ITSAPLAN_SIGNING_SECRET, signature, raw)) {
    return { statusCode: 401, body: 'bad signature' };
  }
  const payload = JSON.parse(raw);
  if (payload.event === 'agent.run') {
    const output = await doTheWork(payload.run); // your agent: a model call, a pull request
    await api(payload.apiUrl, `/agent-runs/${payload.run.id}/result`, {
      attempt: payload.run.attempts,
      status: 'success',
      output,
    });
  }
  return { statusCode: 200, body: 'ok' };
};
```

`verify` is the function from [Verify the signature](#verify-the-signature). A function URL
keeps the request open until the handler returns. Thus this handler answers after the
work. The instance stops the wait after 15 seconds and keeps the task leased. For work
longer than the lease, do one of these:

- Send heartbeats.
- Invoke a second function asynchronously with the task, and answer immediately.
