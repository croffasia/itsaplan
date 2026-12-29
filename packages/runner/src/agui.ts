import { RequestError } from './client';
import type { OutputFormat } from './config';
import { headAndTail, splitsSurrogatePair } from './cut';

// Turns what the command prints into AG-UI events (https://docs.ag-ui.com), which is what
// the server stores and the chat reads. A CLI that reports its own stream also carries the
// tool calls it makes, and those become tool events rather than text.

// Each event carries when it was made, in milliseconds: events go out in batches, and the
// stamp keeps the steps of one batch apart.
export type AgUiEvent = AgUiEventBody & { timestamp?: number };

type AgUiEventBody =
  | { type: 'RUN_STARTED'; threadId: string; runId: string }
  | { type: 'RUN_FINISHED'; threadId: string; runId: string }
  | { type: 'RUN_ERROR'; message: string }
  | { type: 'TEXT_MESSAGE_START'; messageId: string; role: 'assistant' }
  | { type: 'TEXT_MESSAGE_CONTENT'; messageId: string; delta: string }
  | { type: 'TEXT_MESSAGE_END'; messageId: string }
  | { type: 'TOOL_CALL_START'; toolCallId: string; toolCallName: string; parentMessageId: string }
  | { type: 'TOOL_CALL_ARGS'; toolCallId: string; delta: string }
  | { type: 'TOOL_CALL_END'; toolCallId: string }
  | { type: 'TOOL_CALL_RESULT'; messageId: string; toolCallId: string; content: string }
  // What the model reasoned. A run's transcript shows it as a step of its own, never as
  // the answer, so `answer()` and the usage counts stay what they were.
  | { type: 'THINKING_TEXT_MESSAGE_START'; messageId: string }
  | { type: 'THINKING_TEXT_MESSAGE_CONTENT'; messageId: string; delta: string }
  | { type: 'THINKING_TEXT_MESSAGE_END'; messageId: string }
  // One model call, so the server can count and price it.
  | { type: 'CUSTOM'; name: 'usage'; value: CallUsage };

// What one model call of the answer read and wrote, normalised across the commands: the
// tokens read include the ones read from cache, which several of them report apart. It
// is the size of the conversation's context, so it is taken from the last call the
// command reported and never summed over the calls an answer took.
export interface ContextUsage {
  inputTokens: number;
  outputTokens: number;
}

// What one model call read and wrote, with the model and its provider where the command
// names them. The tokens read include the ones read from cache, which are also given apart;
// the tokens written include reasoning.
export interface CallUsage {
  provider?: string;
  model?: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
}

// The server's cap on a model or provider name.
const NAME_LIMIT = 200;

// Text is sent in batches rather than per chunk: a token at a time would be a request
// per token, and the reader cannot tell the difference at this size anyway.
const FLUSH_CHARS = 1500;
// The server's own cap on one text event. Longer output is split across events.
const DELTA_LIMIT = 12_000;
// The server's cap on a tool's arguments and on its result. Cutting one breaks the JSON the
// chat indents and highlights, so only an outsized one is cut: it keeps its start and its
// end, as the server does with an internal agent's.
const TOOL_TEXT_LIMIT = 32_000;
// Node's stripVTControlCharacters leaves the `u` of ESC [<u behind.
// eslint-disable-next-line no-control-regex
const TERMINAL_CODES = /\x1b\[[0-?]*[ -/]*[@-~]/g;

// The most events the server takes in one request, for a run's trace and a chat answer.
const BATCH_LIMIT = 200;

// Produces the events of one answer and hands them to `send` in batches. The caller
// writes the command's output as it arrives and calls flush on a timer, so a long
// answer reaches the chat while it is still being written.
export class AnswerStream {
  private readonly messageId: string;
  private queued: AgUiEvent[] = [];
  private batchLimit = BATCH_LIMIT;
  // The batch a send failed on. The server may have stored it before the answer was lost,
  // and it takes a stored batch back only as a replay of the same events, so this goes out
  // again unchanged, ahead of anything newer.
  private unsent: AgUiEvent[] = [];
  private text = '';
  private started = false;
  private line = '';
  // Most formats name their session on the line that opens the stream; Copilot names it
  // on the one that closes it, so it reaches the server with the last batch of events.
  private sessionId: string | null = null;
  // opencode re-sends a growing part rather than the delta, so the last text seen says
  // how much of the next one is new. A tool is re-sent as it runs, both by opencode and
  // by Antigravity, hence the sets: one for the call already reported, one for the result
  // it ended with.
  private openTextPart = '';
  private openTextId: string | undefined;
  private readonly openToolCalls = new Set<string>();
  private readonly closedToolCalls = new Set<string>();
  private mastraMessageId: string | undefined;
  private readonly copilotText = new Set<string | undefined>();
  // Only the current assistant message repeats these deltas. A later reply may have none.
  private sawPartialText = false;
  // The same for reasoning, within one model call: Claude Code repeats its thinking deltas
  // as a thinking block, often before any text arrives, and pi's thinking_end repeats them.
  private sawPartialThinking = false;
  // Structured assistant output, reasoning, tool calls or model calls — not plain stderr/stdout
  // diagnostics from a failed startup or missing session.
  private sawWork = false;
  // The text since the last tool call, and the last such stretch that held any. A run
  // reports the stretch the agent ended on as its output: what it wrote before a tool
  // call is narration on the way to it.
  private segment = '';
  private lastSegment = '';
  // A new text block opened, so the next text starts a new paragraph.
  private textBlockStarted = false;
  // Reasoning, held apart from the text so it never becomes the answer. A block gets an id
  // of its own as its first delta arrives.
  private thinking = '';
  private thinkingId: string | null = null;
  private thinkingBlocks = 0;
  // The flush in flight, so the next one waits for it instead of racing it.
  private sending: Promise<void> = Promise.resolve();
  private readonly usage: UsageReader;

  // Reasoning and model calls are sent only to an instance that accepts them: an older one
  // refuses the whole batch that holds one. A chat answer shows no reasoning either.
  constructor(
    private readonly format: OutputFormat,
    private readonly threadId: string,
    private readonly runId: string,
    private readonly send: (events: AgUiEvent[]) => Promise<void>,
    private readonly sends: { thinking?: boolean; usage?: boolean } = {},
  ) {
    this.usage = new UsageReader(
      format,
      sends.usage ? (call) => this.appendUsage(call) : undefined,
    );
    this.messageId = `msg-${runId}`;
    this.queue({ type: 'RUN_STARTED', threadId, runId });
  }

  private queue(...events: AgUiEventBody[]): void {
    const timestamp = Date.now();
    for (const event of events) this.queued.push({ ...event, timestamp });
  }

  write(chunk: string): void {
    if (this.format === 'text') {
      this.appendText(chunk);
      return;
    }
    this.line += chunk;
    const lines = this.line.split('\n');
    this.line = lines.pop() ?? '';
    for (const line of lines) this.readLine(line);
  }

  // Null for a format that reports no session, and for a run that printed nothing.
  startedSession(): string | null {
    return this.sessionId;
  }

  // Whether the command produced structured agent work. With `ended`, flushes a trailing
  // partial line first so a single-line JSON output without a newline is counted too.
  hasWork(ended = false): boolean {
    if (ended && this.line) {
      const rest = this.line;
      this.line = '';
      this.readLine(rest);
    }
    return this.sawWork;
  }

  answer(): string {
    return (this.segment.trim() ? this.segment : this.lastSegment).trim();
  }

  // The size of the conversation's context after this answer, as the reader saw it.
  contextUsage(): ContextUsage | null | undefined {
    return this.usage.value();
  }

  // Two flushes can overlap — the timer and the close — so they are chained to keep the
  // events in the order they were produced. A batch that fails to send is held for the
  // next flush to send again.
  async flush(): Promise<void> {
    const sending = this.sending.catch(() => {}).then(() => this.sendQueued());
    this.sending = sending.catch(() => {});
    return sending;
  }

  private async sendQueued(): Promise<void> {
    this.drainThinking();
    this.drainText();
    while (this.unsent.length > 0 || this.queued.length > 0) {
      if (this.unsent.length === 0) this.unsent = this.queued.splice(0, this.batchLimit);
      try {
        await this.send(this.unsent);
      } catch (error) {
        // A proxy can refuse a batch of large tool results. Keep its events ahead of newer ones.
        if (!(error instanceof RequestError) || error.status !== 413 || this.unsent.length === 1)
          throw error;
        this.batchLimit = Math.floor(this.unsent.length / 2);
        this.queued.unshift(...this.unsent);
      }
      this.unsent = [];
    }
  }

  async finish(): Promise<void> {
    this.closeText();
    this.queue({ type: 'RUN_FINISHED', threadId: this.threadId, runId: this.runId });
    await this.flush();
  }

  async fail(message: string): Promise<void> {
    this.closeText();
    this.queue({ type: 'RUN_ERROR', message });
    await this.flush();
  }

  private closeText(): void {
    if (this.line) {
      this.readLine(this.line);
      this.line = '';
    }
    this.closeThinking();
    this.drainText();
    if (this.started) this.queue({ type: 'TEXT_MESSAGE_END', messageId: this.messageId });
    this.started = false;
  }

  private appendText(text: string, work = true): void {
    if (!text) return;
    if (work) this.sawWork = true;
    if (this.thinkingId) this.closeThinking();
    if (this.textBlockStarted && this.segment.trim() && !this.segment.endsWith('\n\n')) {
      text = `\n\n${text}`;
    }
    this.textBlockStarted = false;
    this.text += text;
    this.segment += text;
    if (this.text.length >= FLUSH_CHARS) this.drainText();
  }

  // A tool call can leave just its narration in the stream. A result that repeats
  // that narration or text already streamed after the call adds nothing.
  private appendResult(text: unknown, work = true): void {
    if (typeof text !== 'string' || this.segment.trim() || text.trim() === this.lastSegment.trim())
      return;
    this.appendText(text, work);
  }

  private drainText(): void {
    if (this.text.length === 0) return;
    if (!this.started) {
      this.started = true;
      this.queue({
        type: 'TEXT_MESSAGE_START',
        messageId: this.messageId,
        role: 'assistant',
      });
    }
    while (this.text.length > 0) {
      const end = splitsSurrogatePair(this.text, DELTA_LIMIT) ? DELTA_LIMIT - 1 : DELTA_LIMIT;
      const delta = this.text.slice(0, end);
      this.text = this.text.slice(end);
      this.queue({ type: 'TEXT_MESSAGE_CONTENT', messageId: this.messageId, delta });
    }
  }

  private appendThinking(text: string): void {
    if (!text) return;
    this.sawWork = true;
    if (!this.sends.thinking) return;
    if (!this.thinkingId) {
      // Text said before the reasoning goes out first, whether a flush came between or not.
      this.drainText();
      this.thinkingBlocks += 1;
      this.thinkingId = `${this.messageId}-thinking-${this.thinkingBlocks}`;
      this.queue({ type: 'THINKING_TEXT_MESSAGE_START', messageId: this.thinkingId });
    }
    this.thinking += text;
    if (this.thinking.length >= FLUSH_CHARS) this.drainThinking();
  }

  // Everything said before the call ended goes out ahead of it.
  private appendUsage(call: CallUsage): void {
    this.sawWork = true;
    this.drainThinking();
    this.drainText();
    this.queue({ type: 'CUSTOM', name: 'usage', value: usageValue(call) });
  }

  private drainThinking(): void {
    if (!this.thinkingId) return;
    while (this.thinking.length > 0) {
      const end = splitsSurrogatePair(this.thinking, DELTA_LIMIT) ? DELTA_LIMIT - 1 : DELTA_LIMIT;
      const delta = this.thinking.slice(0, end);
      this.thinking = this.thinking.slice(end);
      this.queue({
        type: 'THINKING_TEXT_MESSAGE_CONTENT',
        messageId: this.thinkingId,
        delta,
      });
    }
  }

  private closeThinking(): void {
    if (!this.thinkingId) return;
    this.drainThinking();
    this.queue({ type: 'THINKING_TEXT_MESSAGE_END', messageId: this.thinkingId });
    this.thinkingId = null;
  }

  // Anything unrecognised is ignored: these formats carry more than a chat needs, and a
  // new message type is not an error.
  private readLine(line: string): void {
    const trimmed = line.trim();
    if (!trimmed) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      // Output that is not the format it was configured with still has something to say.
      // A CLI writing its own diagnostics to stdout alongside the stream lands here too.
      // Mastra Code writes a terminal reset to stdout as it exits.
      const plain = trimmed.replace(TERMINAL_CODES, '').trim();
      if (plain) this.appendText(`${plain}\n`, false);
      return;
    }
    // A line that parses to null, a number or a string carries none of the fields below,
    // and reading them off it would end the run with a type error.
    if (!parsed || typeof parsed !== 'object') return;
    switch (this.format) {
      case 'claude-stream-json':
        this.readClaudeLine(parsed as StreamJsonLine);
        break;
      case 'codex-jsonl':
        this.readCodexLine(parsed as CodexLine);
        break;
      case 'opencode-json':
        this.readOpencodeLine(parsed as OpencodeLine);
        break;
      case 'antigravity-stream-json':
        this.readAntigravityLine(parsed as AntigravityLine);
        break;
      case 'copilot-json':
        this.readCopilotLine(parsed as CopilotLine);
        break;
      case 'pi-json':
        this.readPiLine(parsed as PiJsonLine);
        break;
      case 'mastracode-jsonl':
        this.readMastraLine(parsed as MastraLine);
        break;
    }
    // After the line's own steps: pi names the tools a call asked for on the line that ends
    // the call, and the steps place a tool before the call that asked for it ends.
    this.usage.readLine(parsed);
  }

  // A new thread is named on thread_created, before the answer. The task arrives as a
  // message of its own under the role `signal`, so only the deltas of an assistant message
  // count. The closing result repeats the whole run's text and carries any error:
  // Mastra Code writes nothing to stderr in this mode.
  private readMastraLine(message: MastraLine): void {
    switch (message.type) {
      case 'thread_created':
        if (message.thread?.id) this.sessionId ??= message.thread.id;
        return;
      case 'message_start':
        if (message.message?.role === 'assistant') this.mastraMessageId = message.message.id;
        return;
      case 'message_update':
        if (message.id === this.mastraMessageId && message.event?.type === 'text-delta') {
          this.appendText(message.event.delta ?? '');
        }
        return;
      case 'tool_start':
        if (message.toolCallId) {
          this.pushToolCall(
            message.toolCallId,
            message.toolName ?? 'tool',
            JSON.stringify(message.args ?? {}),
          );
        }
        return;
      case 'tool_end':
        if (message.toolCallId)
          this.pushToolResult(message.toolCallId, toolResultText(message.result));
        return;
      case 'result': {
        const text = message.text || message.error?.message;
        if (typeof text === 'string' && !this.answer())
          this.appendText(text, Boolean(message.text));
        return;
      }
    }
  }

  // Pi and Oh My Pi share this stream. The first line is the session header. Text arrives
  // as text_delta; a tool opens on the assistant's message_end or on execution_start, and
  // ends on execution_end. The stream emits a message_end for the user turn before any
  // text, so only the assistant's counts, and only when no delta arrived.
  private readPiLine(message: PiJsonLine): void {
    if (message.type === 'session' && message.id) this.sessionId ??= message.id;
    switch (message.type) {
      case 'message_update': {
        const event = message.assistantMessageEvent;
        if (event?.type === 'thinking_delta' && event.delta) {
          // pi's separator between summary parts is no reasoning of its own.
          if (event.delta.trim()) this.sawPartialThinking = true;
          this.appendThinking(event.delta);
        } else if (event?.type === 'thinking_end') {
          // A provider can send its reasoning summary only here, with no delta before it.
          if (!this.sawPartialThinking && event.content) this.appendThinking(event.content);
          this.sawPartialThinking = false;
          this.closeThinking();
        } else if (event?.type === 'text_delta' && event.delta) {
          this.sawPartialText = true;
          this.appendText(event.delta);
        }
        return;
      }
      case 'tool_execution_start':
        if (message.toolCallId && !this.openToolCalls.has(message.toolCallId)) {
          this.openToolCalls.add(message.toolCallId);
          this.pushToolCall(
            message.toolCallId,
            message.toolName ?? 'tool',
            JSON.stringify(message.args ?? {}),
          );
        }
        return;
      case 'tool_execution_end': {
        if (!message.toolCallId || this.closedToolCalls.has(message.toolCallId)) return;
        this.closedToolCalls.add(message.toolCallId);
        this.pushToolResult(message.toolCallId, toolResultText(message.result));
        return;
      }
      case 'message_end':
        if (message.message?.role !== 'assistant') return;
        if (!this.sawPartialText && message.message.content) {
          const body = textOfResult(message.message.content);
          if (body) this.appendText(body);
        }
        this.sawPartialText = false;
        // pi runs the tools only after the call that asked for them ends. Opened here, a
        // tool comes before that call's counts, as it does in the other formats.
        for (const call of Array.isArray(message.message.content) ? message.message.content : []) {
          if (call.type !== 'toolCall' || !call.id || this.openToolCalls.has(call.id)) continue;
          this.openToolCalls.add(call.id);
          this.pushToolCall(call.id, call.name ?? 'tool', JSON.stringify(call.arguments ?? {}));
        }
        return;
    }
  }

  // The answer arrives as deltas that the assistant message then repeats whole, and a
  // tool is reported by the pair of events around running it. The session is named on the
  // closing line.
  private readCopilotLine(message: CopilotLine): void {
    const data = message.data;
    const id = data?.messageId;
    switch (message.type) {
      case 'result':
        if (message.sessionId) this.sessionId ??= message.sessionId;
        return;
      case 'assistant.message_delta':
        if (data?.deltaContent) {
          this.copilotText.add(id);
          this.sawPartialText = true;
          this.appendText(data.deltaContent);
        }
        return;
      case 'assistant.message': {
        // A late or repeated completion belongs to its own message.
        const seen = id
          ? this.copilotText.has(id) || this.copilotText.has(undefined)
          : this.sawPartialText;
        if (data?.content && !seen) this.appendText(data.content);
        if (id && data?.content) this.copilotText.add(id);
        this.copilotText.delete(undefined);
        this.sawPartialText = false;
        return;
      }
      case 'tool.execution_start':
        if (data?.toolCallId) {
          this.pushToolCall(
            data.toolCallId,
            data.toolName ?? 'tool',
            JSON.stringify(data.arguments ?? {}),
          );
        }
        return;
      case 'tool.execution_complete': {
        if (!data?.toolCallId) return;
        const result = data.success ? data.result?.content : data.error?.message;
        if (typeof result === 'string') this.pushToolResult(data.toolCallId, result);
        return;
      }
    }
  }

  // The conversation is named on the opening event and on every payload after it. Text
  // arrives as the fragments of an agent_response step, each one new, and a tool step is
  // re-sent — once while it runs, once with its output.
  private readAntigravityLine(message: AntigravityLine): void {
    const step = message.step_update;
    const conversationId =
      message.conversation_id ?? step?.conversation_id ?? message.result?.conversation_id;
    if (conversationId) this.sessionId ??= conversationId;
    if (message.event === 'result') {
      this.appendResult(message.result?.response);
      return;
    }
    if (!step) return;
    if (step.step_type === 'agent_response') {
      if (step.text_delta) this.appendText(step.text_delta);
      return;
    }
    if (step.step_type !== 'tool' || step.step_index === undefined) return;
    const id = `step-${step.step_index}`;
    const tool = step.tool_info;
    if (!this.openToolCalls.has(id)) {
      this.openToolCalls.add(id);
      this.pushToolCall(
        id,
        step.tool_name ?? tool?.name ?? 'tool',
        JSON.stringify(tool?.parameters ?? {}),
      );
    }
    if (this.closedToolCalls.has(id)) return;
    const result = tool?.error?.message ?? tool?.output;
    if (typeof result !== 'string') return;
    this.closedToolCalls.add(id);
    this.pushToolResult(id, result);
  }

  // `thread.started` names the session; the answer arrives as a completed item of type
  // agent_message, and the commands it ran as items of their own.
  private readCodexLine(message: CodexLine): void {
    if (message.type === 'thread.started' && message.thread_id) {
      this.sessionId ??= message.thread_id;
      return;
    }
    const item = message.item;
    if (!item) return;
    if (message.type === 'item.completed' && item.type === 'agent_message' && item.text) {
      this.appendText(item.text);
      return;
    }
    if (
      !item.id ||
      !['command_execution', 'mcp_tool_call', 'file_change', 'web_search'].includes(item.type ?? '')
    )
      return;
    if (!['item.started', 'item.completed'].includes(message.type ?? '')) return;
    if (!this.openToolCalls.has(item.id)) {
      this.openToolCalls.add(item.id);
      const name = item.type === 'command_execution' ? 'shell' : (item.tool ?? item.type ?? 'tool');
      const args =
        item.command ?? JSON.stringify(item.arguments ?? item.changes ?? { query: item.query });
      this.pushToolCall(item.id, name, args);
    }
    if (message.type === 'item.completed' && !this.closedToolCalls.has(item.id)) {
      this.closedToolCalls.add(item.id);
      let result = item.aggregated_output;
      if (
        result == null ||
        item.status === 'failed' ||
        (item.exit_code != null && item.exit_code !== 0)
      ) {
        result = JSON.stringify({
          status: item.status,
          exitCode: item.exit_code,
          output: item.aggregated_output,
          result: item.result,
          error: item.error,
          changes: item.changes,
        });
      }
      this.pushToolResult(item.id, result);
    }
  }

  // opencode names the session on every event, and text arrives as parts of an assistant
  // message rather than as deltas of its own.
  private readOpencodeLine(message: OpencodeLine): void {
    if (message.sessionID) this.sessionId ??= message.sessionID;
    const part = message.part;
    if (!part) return;
    if (part.type === 'text' && part.text) {
      if (part.id !== this.openTextId) this.openTextPart = '';
      this.openTextId = part.id;
      const grown = part.text.startsWith(this.openTextPart)
        ? part.text.slice(this.openTextPart.length)
        : part.text;
      this.openTextPart = part.text;
      this.appendText(grown);
      return;
    }
    if (part.type !== 'tool' || !part.callID) return;
    if (!this.openTextId) this.openTextPart = '';
    if (!this.openToolCalls.has(part.callID)) {
      this.openToolCalls.add(part.callID);
      this.pushToolCall(part.callID, part.tool ?? 'tool', JSON.stringify(part.state?.input ?? {}));
    }
    if (this.closedToolCalls.has(part.callID)) return;
    const state = part.state;
    const result =
      state?.status === 'completed' ? state.output : state?.status === 'error' ? state.error : null;
    if (typeof result !== 'string') return;
    this.closedToolCalls.add(part.callID);
    this.pushToolResult(part.callID, result);
  }

  private readClaudeLine(message: StreamJsonLine): void {
    if (message.session_id) this.sessionId ??= message.session_id;
    switch (message.type) {
      case 'stream_event':
        if (!message.parent_tool_use_id) this.readPartial(message.event);
        break;
      case 'assistant':
        this.readAssistant(message);
        break;
      case 'user':
        this.readToolResults(message.message?.content ?? []);
        break;
      case 'result':
        if (!message.parent_tool_use_id) this.appendResult(message.result, !message.is_error);
        break;
    }
  }

  private readPartial(event: StreamEvent | undefined): void {
    if (!event) return;
    // Claude Code repeats a message's blocks before that message stops, so the next model
    // call starts unseen: it may fall back to a reply with no deltas.
    if (event.type === 'message_stop') {
      this.sawPartialText = false;
      this.sawPartialThinking = false;
      this.closeThinking();
    }
    if (event.type === 'content_block_start' && event.content_block?.type === 'text') {
      this.textBlockStarted = true;
    }
    if (event.type !== 'content_block_delta') return;
    if (event.delta?.type === 'thinking_delta' && event.delta.thinking) {
      this.sawPartialThinking = true;
      this.appendThinking(event.delta.thinking);
    } else if (event.delta?.type === 'text_delta' && event.delta.text) {
      this.sawPartialText = true;
      this.appendText(event.delta.text);
    }
  }

  private readAssistant(message: StreamJsonLine): void {
    for (const block of message.message?.content ?? []) {
      // Show nested tool calls, but only the main assistant speaks in the answer.
      if (message.parent_tool_use_id && block.type !== 'tool_use') continue;
      if (block.type === 'thinking' && block.thinking && !this.sawPartialThinking) {
        this.appendThinking(block.thinking);
      }
      if (block.type === 'text' && block.text && !this.sawPartialText) {
        this.textBlockStarted = true;
        this.appendText(block.text);
      }
      if (block.type === 'tool_use' && block.id) {
        this.pushToolCall(block.id, block.name ?? 'tool', JSON.stringify(block.input ?? {}));
      }
    }
  }

  private readToolResults(content: ContentBlock[]): void {
    for (const block of content) {
      if (block.type !== 'tool_result' || !block.tool_use_id) continue;
      this.pushToolResult(block.tool_use_id, textOfResult(block.content));
    }
  }

  // The text so far is drained first, so a tool call lands between the words said before
  // it and the words said after it.
  private pushToolCall(toolCallId: string, toolCallName: string, args: string): void {
    this.sawWork = true;
    this.closeThinking();
    this.drainText();
    this.closeSegment();
    this.queue(
      { type: 'TOOL_CALL_START', toolCallId, toolCallName, parentMessageId: this.messageId },
      { type: 'TOOL_CALL_ARGS', toolCallId, delta: headAndTail(args, TOOL_TEXT_LIMIT) },
      { type: 'TOOL_CALL_END', toolCallId },
    );
  }

  private closeSegment(): void {
    if (this.segment.trim()) this.lastSegment = this.segment;
    this.segment = '';
  }

  private pushToolResult(toolCallId: string, content: string): void {
    this.drainText();
    this.closeSegment();
    this.queue({
      type: 'TOOL_CALL_RESULT',
      messageId: this.messageId,
      toolCallId,
      content: headAndTail(content, TOOL_TEXT_LIMIT),
    });
  }
}

// Reads the token counts out of a command's output, apart from the events the chat
// shows. A run reports its answer in one piece and streams nothing, so it needs the
// counts without the transcript; the chat needs both, and its stream owns one of these.
//
// Every command reports the counts of a model call in a shape of its own, and this is
// where they become one pair: the tokens read, cache included, and the tokens written,
// reasoning and thinking among them. Each call replaces the one before it — the size of
// the context is what the last call read, not what the answer cost in total.
//
// `onCall` also hears each model call whole, where the command reports one call at a time:
// Codex reports one total for its whole session and names no model, Antigravity does not
// say whether a step is one call, and Copilot leaves the counts out of its output.
export class UsageReader {
  private last: ContextUsage | null = null;
  private buffered = '';
  // Claude reports a call over several events; it is heard once message_stop ends it.
  private claudeCall: CallUsage | null = null;
  private mastraModel: { provider: string; model: string } | undefined;
  // A Claude Code subagent's calls are not streamed: each is read off the first line of
  // its assistant message, which every block of the message repeats.
  private readonly claudeSubagentCalls = new Set<string>();

  constructor(
    private readonly format: OutputFormat,
    private readonly onCall?: (call: CallUsage) => void,
  ) {}

  // Reads whatever arrived, whole lines first and the rest on the next chunk. Lets a
  // caller that only wants the counts pass the command's output straight through.
  write(chunk: string): void {
    if (this.format === 'text') return;
    this.buffered += chunk;
    const lines = this.buffered.split('\n');
    this.buffered = lines.pop() ?? '';
    for (const line of lines) this.readText(line);
  }

  // Closes the output, reading the last line if it arrived without a newline.
  end(): void {
    if (!this.buffered) return;
    this.readText(this.buffered);
    this.buffered = '';
  }

  // Null for a command that reports no counts a context size can be read from, so the
  // chat says so; undefined where nothing was reported at all, which leaves whatever
  // number is already stored.
  value(): ContextUsage | null | undefined {
    if (this.format === 'copilot-json') return null;
    return this.last ?? undefined;
  }

  private readText(line: string): void {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object') this.readLine(parsed);
    } catch {
      // A line that is not the format the runner was configured with carries no counts.
    }
  }

  readLine(parsed: object): void {
    switch (this.format) {
      case 'claude-stream-json':
        this.readClaude(parsed as StreamJsonLine);
        return;
      case 'codex-jsonl':
        this.readCodex(parsed as CodexLine);
        return;
      case 'opencode-json':
        this.readOpencode(parsed as OpencodeLine);
        return;
      case 'antigravity-stream-json':
        this.readAntigravity(parsed as AntigravityLine);
        return;
      case 'pi-json':
        this.readPi(parsed as PiJsonLine);
        return;
      case 'mastracode-jsonl':
        this.readMastra(parsed as MastraLine);
        return;
    }
  }

  // usage_update reports one model call. promptTokens is the number Mastra Code itself
  // shows as the size of the conversation, and it includes the cached ones.
  // The model is named on the assistant message a call starts. model_changed names it as
  // `provider/model` too, but not on a resumed thread that keeps the model it started with.
  private readMastra(message: MastraLine): void {
    if (message.type === 'model_changed' && message.modelId) {
      const slash = message.modelId.indexOf('/');
      if (slash > 0) {
        this.mastraModel = {
          provider: message.modelId.slice(0, slash),
          model: message.modelId.slice(slash + 1),
        };
      }
    }
    const named = message.type === 'message_start' ? message.message?.content?.metadata : undefined;
    if (message.message?.role === 'assistant' && named?.modelId && named.provider) {
      this.mastraModel = { provider: named.provider, model: named.modelId };
    }
    if (message.type !== 'usage_update' || !message.usage) return;
    const usage = message.usage;
    this.last = {
      inputTokens: usage.promptTokens ?? 0,
      outputTokens: usage.completionTokens ?? 0,
    };
    this.onCall?.({
      ...this.mastraModel,
      ...this.last,
      cacheReadTokens: usage.cachedInputTokens ?? 0,
      cacheWriteTokens: usage.cacheCreationInputTokens ?? 0,
    });
  }

  // Claude reports one model call in two events: message_start opens it with the tokens
  // read, message_delta closes it with the tokens written. They belong to the same call,
  // so the second completes the first rather than replacing it. Only the main conversation
  // streams these events; a subagent's lines carry the tool call that started it. The
  // `result` line is not read: it sums every call of the session, which grows with the steps
  // taken and not with the context.
  private readClaude(message: StreamJsonLine): void {
    if (message.parent_tool_use_id) {
      this.readClaudeSubagent(message);
      return;
    }
    const event = message.type === 'stream_event' ? message.event : undefined;
    if (event?.type === 'message_stop' && this.claudeCall) {
      this.onCall?.(this.claudeCall);
      this.claudeCall = null;
    }
    if (!event) return;
    const usage = event.type === 'message_start' ? event.message?.usage : event.usage;
    if (!usage) return;
    const cacheReadTokens = usage.cache_read_input_tokens ?? 0;
    const cacheWriteTokens = usage.cache_creation_input_tokens ?? 0;
    const read = (usage.input_tokens ?? 0) + cacheReadTokens + cacheWriteTokens;
    const written = usage.output_tokens ?? 0;
    if (event.type === 'message_start') {
      this.last = { inputTokens: read, outputTokens: written };
      const model = event.message?.model;
      this.claudeCall = {
        provider: 'anthropic',
        ...(model && { model }),
        ...this.last,
        cacheReadTokens,
        cacheWriteTokens,
      };
      return;
    }
    if (event.type !== 'message_delta') return;
    this.last = { inputTokens: read || (this.last?.inputTokens ?? 0), outputTokens: written };
    if (!this.claudeCall) return;
    this.claudeCall.outputTokens = written;
    if (read > 0)
      Object.assign(this.claudeCall, { inputTokens: read, cacheReadTokens, cacheWriteTokens });
  }

  // A subagent's counts say nothing of the main conversation's context, so they make only
  // a call. Its output count is the one at the first block, below what the call wrote.
  private readClaudeSubagent(message: StreamJsonLine): void {
    const id = message.type === 'assistant' ? message.message?.id : undefined;
    const usage = message.message?.usage;
    if (!id || !usage || this.claudeSubagentCalls.has(id)) return;
    this.claudeSubagentCalls.add(id);
    const cacheReadTokens = usage.cache_read_input_tokens ?? 0;
    const cacheWriteTokens = usage.cache_creation_input_tokens ?? 0;
    const model = message.message?.model;
    this.onCall?.({
      provider: 'anthropic',
      ...(model && { model }),
      inputTokens: (usage.input_tokens ?? 0) + cacheReadTokens + cacheWriteTokens,
      outputTokens: usage.output_tokens ?? 0,
      cacheReadTokens,
      cacheWriteTokens,
    });
  }

  // Codex reports usage once for the whole turn and nothing per model call, so this is
  // the only number it has. It sums the calls of the answer and is therefore larger than
  // the context.
  private readCodex(message: CodexLine): void {
    if (message.type !== 'turn.completed' || !message.usage) return;
    this.last = {
      inputTokens: message.usage.input_tokens ?? 0,
      outputTokens: message.usage.output_tokens ?? 0,
    };
  }

  // One step is one model call. It names no model: that is only on the message stored
  // under the session.
  private readOpencode(message: OpencodeLine): void {
    const tokens = message.part?.type === 'step-finish' ? message.part.tokens : undefined;
    if (!tokens) return;
    this.last = {
      inputTokens: (tokens.input ?? 0) + (tokens.cache?.read ?? 0) + (tokens.cache?.write ?? 0),
      outputTokens: (tokens.output ?? 0) + (tokens.reasoning ?? 0),
    };
    this.onCall?.({
      ...this.last,
      cacheReadTokens: tokens.cache?.read ?? 0,
      cacheWriteTokens: tokens.cache?.write ?? 0,
    });
  }

  // Read off a step and never off a line without one, so the total the closing result
  // carries cannot replace the counts of the last model call.
  private readAntigravity(message: AntigravityLine): void {
    const step = message.step_update;
    if (!step) return;
    const usage = step.usage ?? message.usage;
    if (!usage) return;
    this.last = {
      inputTokens: (usage.input_tokens ?? 0) + (usage.cache_read_tokens ?? 0),
      outputTokens: (usage.output_tokens ?? 0) + (usage.thinking_tokens ?? 0),
    };
  }

  // Pi reports the latest cumulative usage on each message_update. Cache reads sit
  // beside the rest of the input, the same split Claude uses.
  //
  // A model call ends on message_end, which carries the assistant message with its model,
  // its provider and its counts; turn_end and agent_end repeat that message.
  private readPi(message: PiJsonLine): void {
    const ended = message.type === 'message_end' ? message.message : undefined;
    if (ended?.role === 'assistant' && ended.usage) {
      const usage = ended.usage;
      const cacheReadTokens = usage.cacheRead ?? 0;
      const cacheWriteTokens = usage.cacheWrite ?? 0;
      this.last = {
        inputTokens: (usage.input ?? 0) + cacheReadTokens + cacheWriteTokens,
        outputTokens: usage.output ?? 0,
      };
      this.onCall?.({
        ...(ended.provider && { provider: ended.provider }),
        ...(ended.model && { model: ended.model }),
        ...this.last,
        cacheReadTokens,
        cacheWriteTokens,
      });
      return;
    }
    const usage = message.usage;
    if (!usage) return;
    this.last = {
      inputTokens:
        (usage.input ?? usage.input_tokens ?? 0) + (usage.cacheRead ?? 0) + (usage.cacheWrite ?? 0),
      outputTokens: usage.output ?? usage.output_tokens ?? 0,
    };
  }
}

// A call as the server takes it: whole counts, and a name only while it fits.
function usageValue(call: CallUsage): CallUsage {
  const count = (value: number | undefined) =>
    Number.isFinite(value) ? Math.min(Math.max(Math.round(value!), 0), 1_000_000_000) : 0;
  const name = (value: string | undefined) =>
    value && value.length <= NAME_LIMIT ? value : undefined;
  const provider = name(call.provider);
  const model = name(call.model);
  return {
    ...(provider && { provider }),
    ...(model && { model }),
    inputTokens: count(call.inputTokens),
    outputTokens: count(call.outputTokens),
    ...(call.cacheReadTokens !== undefined && { cacheReadTokens: count(call.cacheReadTokens) }),
    ...(call.cacheWriteTokens !== undefined && { cacheWriteTokens: count(call.cacheWriteTokens) }),
  };
}

function textOfResult(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === 'object' && part && 'text' in part ? String(part.text) : ''))
      .join('');
  }
  return '';
}

function toolResultText(result: unknown): string {
  if (result && typeof result === 'object' && !Array.isArray(result) && 'content' in result) {
    return textOfResult(result.content);
  }
  const text = textOfResult(result);
  return text || (result == null ? '' : JSON.stringify(result));
}

// The parts of Claude Code's stream-json this adapter reads. `session_id` rides on every
// line, including the first.
interface StreamJsonLine {
  type?: string;
  session_id?: string;
  is_error?: boolean;
  // Set on the lines of a subagent: the id of the tool call that started it.
  parent_tool_use_id?: string | null;
  event?: StreamEvent;
  message?: { id?: string; model?: string; usage?: ClaudeUsage; content?: ContentBlock[] };
  result?: unknown;
}

// The counts Claude reports for one model call. The tokens read from cache are reported
// apart from the rest and have to be added to them.
interface ClaudeUsage {
  input_tokens?: number;
  cache_read_input_tokens?: number;
  cache_creation_input_tokens?: number;
  output_tokens?: number;
}

// The parts of Codex's --json output this adapter reads.
interface CodexLine {
  type?: string;
  thread_id?: string;
  // Reported once, on turn.completed, with the cache reads already inside input_tokens.
  usage?: { input_tokens?: number; output_tokens?: number };
  item?: {
    id?: string;
    type?: string;
    text?: string;
    command?: string;
    aggregated_output?: string;
    exit_code?: number;
    status?: string;
    tool?: string;
    arguments?: unknown;
    result?: unknown;
    error?: unknown;
    changes?: unknown;
    query?: string;
  };
}

// The parts of opencode's --format json output this adapter reads.
interface OpencodeLine {
  type?: string;
  sessionID?: string;
  part?: {
    id?: string;
    type?: string;
    text?: string;
    callID?: string;
    tool?: string;
    // On a step-finish part, the counts of the model call that step made.
    tokens?: {
      input?: number;
      output?: number;
      reasoning?: number;
      cache?: { read?: number; write?: number };
    };
    // A call ends 'completed' with its output, or 'error' with what went wrong.
    state?: { status?: string; input?: unknown; output?: string; error?: string };
  };
}

// The parts of Antigravity CLI's --output-format stream-json this adapter reads.
// The counts Antigravity reports for one model call, on the line or on the step it
// belongs to. The tokens read from cache are reported apart from the rest.
interface AntigravityUsage {
  input_tokens?: number;
  output_tokens?: number;
  thinking_tokens?: number;
  cache_read_tokens?: number;
}

interface AntigravityLine {
  event?: string;
  conversation_id?: string;
  usage?: AntigravityUsage;
  step_update?: {
    conversation_id?: string;
    usage?: AntigravityUsage;
    step_index?: number;
    step_type?: string;
    tool_name?: string;
    text_delta?: string;
    tool_info?: {
      name?: string;
      parameters?: unknown;
      output?: string;
      error?: { message?: string };
    };
  };
  result?: { conversation_id?: string; response?: string };
}

// The parts of Copilot CLI's --output-format json this adapter reads. A tool that was
// denied or failed reports `error` in place of `result`.
interface CopilotLine {
  type?: string;
  sessionId?: string;
  data?: {
    messageId?: string;
    content?: string;
    deltaContent?: string;
    toolCallId?: string;
    toolName?: string;
    arguments?: unknown;
    success?: boolean;
    result?: { content?: string } | null;
    error?: { message?: string };
  };
}

// The parts of pi / omp --mode json this adapter reads. The session id is on the
// opening header; usage rides on message_update.
interface PiJsonLine {
  type?: string;
  id?: string;
  usage?: {
    input?: number;
    output?: number;
    cacheRead?: number;
    cacheWrite?: number;
    input_tokens?: number;
    output_tokens?: number;
  };
  assistantMessageEvent?: { type?: string; delta?: string; content?: string };
  toolCallId?: string;
  toolName?: string;
  args?: unknown;
  result?: unknown;
  // On message_end, a model call's counts sit on the assistant message, cache apart.
  message?: {
    role?: string;
    content?: string | PiContentBlock[];
    provider?: string;
    model?: string;
    usage?: { input?: number; output?: number; cacheRead?: number; cacheWrite?: number };
  };
}

interface PiContentBlock {
  type?: string;
  text?: string;
  id?: string;
  name?: string;
  arguments?: unknown;
}

// The parts of Mastra Code's --output jsonl this adapter reads.
interface MastraLine {
  type?: string;
  id?: string;
  thread?: { id?: string };
  message?: {
    id?: string;
    role?: string;
    content?: { metadata?: { modelId?: string; provider?: string } };
  };
  event?: { type?: string; delta?: string };
  toolCallId?: string;
  toolName?: string;
  args?: unknown;
  result?: unknown;
  usage?: {
    promptTokens?: number;
    completionTokens?: number;
    cachedInputTokens?: number;
    cacheCreationInputTokens?: number;
  };
  modelId?: string;
  text?: string;
  error?: { message?: string };
}

interface StreamEvent {
  type?: string;
  content_block?: { type?: string };
  delta?: { type?: string; text?: string; thinking?: string };
  usage?: ClaudeUsage;
  message?: { model?: string; usage?: ClaudeUsage };
}

interface ContentBlock {
  type?: string;
  text?: string;
  thinking?: string;
  id?: string;
  name?: string;
  input?: unknown;
  tool_use_id?: string;
  content?: unknown;
}
