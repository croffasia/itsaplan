import type { AiChatPart } from '@/lib/api/endpoints/agentChat';
import type { IssueAgentTraceSpan } from '@/lib/api/endpoints/issues';

// One step of a run. A model part is one call to the model. `id` stays the same while a live
// run adds steps before it. `durationMs` is absent when the trace does not say when the step
// ended; `running` marks a step the trace records as still going.
export type TracePart = (
  AiChatPart | { type: 'model' | 'model-wait' } | { type: 'thinking'; text: string }
) & {
  id: string;
  receivedAt: string;
  durationMs?: number;
  error?: string;
  running?: boolean;
};

// A run's steps from its trace, of an internal and an external agent alike, in the order
// they started. A `model_inference` span is the provider call alone; the `model_generation`
// and `model_step` spans around it also cover the tool calls, so they are left out. A trace
// that kept none of the model's text ends on the run's answer.
export function traceParts(spans: IssueAgentTraceSpan[]): TracePart[] {
  const parts: TracePart[] = [];
  for (const span of spans) {
    if (span.type === 'model_inference') {
      parts.push({ type: 'model', ...stepOf(span) });
    } else if (span.type === 'generic' && span.name === 'model-wait') {
      parts.push({ type: 'model-wait', ...stepOf(span) });
    } else if (span.type === 'tool_call' || span.type === 'mcp_tool_call') {
      parts.push({
        type: 'tool',
        toolCallId: span.spanId,
        toolName: toolNameOf(span.name),
        args: textOf(span.input),
        result: textOf(span.output),
        ...stepOf(span),
      });
    } else if (span.type === 'model_chunk') {
      const text = answerOf(span.output);
      const kind = (span.attributes as { chunkType?: unknown } | null)?.chunkType;
      const step = { id: span.spanId, receivedAt: span.startedAt };
      if (text && kind === 'text') parts.push({ type: 'text', text, ...step });
      if (text && kind === 'reasoning') parts.push({ type: 'thinking', text, ...step });
    }
  }
  const run = spans.find((span) => span.parentSpanId == null);
  if (!run) return parts;
  const endedAt = run.endedAt ?? run.startedAt;
  const answer = answerOf(run.output);
  if (answer && !parts.some((part) => part.type === 'text')) {
    parts.push({ type: 'text', text: answer, id: `${run.spanId}:answer`, receivedAt: endedAt });
  }
  const error = errorOf(run.error);
  if (error) {
    parts.push({
      type: 'text',
      text: error,
      id: `${run.spanId}:error`,
      receivedAt: endedAt,
      error,
    });
  }
  return parts;
}

function stepOf(
  span: IssueAgentTraceSpan,
): Pick<TracePart, 'id' | 'receivedAt' | 'durationMs' | 'error' | 'running'> {
  const error = errorOf(span.error);
  return {
    id: span.spanId,
    receivedAt: span.startedAt,
    ...(span.durationMs != null && { durationMs: span.durationMs }),
    ...(error && { error }),
    ...(span.status === 'running' && { running: true }),
  };
}

// Mastra names a tool span `tool: '<name>'`, and an MCP one `mcp_tool: '<name>' on '<server>'`.
function toolNameOf(spanName: string): string {
  return /^(?:mcp_)?tool: '([^']*)'/.exec(spanName)?.[1] ?? spanName;
}

function textOf(value: unknown): string | undefined {
  if (value == null) return undefined;
  return typeof value === 'string' ? value : JSON.stringify(value);
}

// A failed span's error is `{ message, … }`.
function errorOf(value: unknown): string | undefined {
  const message = (value as { message?: unknown } | null)?.message;
  return typeof message === 'string' ? message : textOf(value);
}

// The agent's span ends with `{ text, object, files }`, and a chunk of text holds `{ text }`.
function answerOf(output: unknown): string | undefined {
  if (typeof output === 'string') return output;
  const text = (output as { text?: unknown } | null)?.text;
  return typeof text === 'string' && text !== '' ? text : undefined;
}
