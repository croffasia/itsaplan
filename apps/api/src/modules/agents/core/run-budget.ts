import { resolveCurrentSpan, SpanType } from '@mastra/core/observability';

// Execution and waiting take turns. The workspace wall clock never pauses.
export class RunBudget {
  private readonly controller = new AbortController();
  readonly signal = this.controller.signal;
  private readonly started = performance.now();
  private waited = 0;
  private timer?: ReturnType<typeof setTimeout>;
  enabled = false;
  usedTool = false;

  constructor(
    private readonly executionMs: number,
    private readonly waitMs: number,
    private readonly wallMs: number,
    private readonly reserve: () => Promise<boolean>,
  ) {
    this.resumeExecution();
  }

  async enable() {
    if (!(await this.reserve())) throw new Error('Agent run claim expired');
    this.enabled = true;
  }

  toolStarted() {
    this.usedTool = true;
  }

  beginWait(): () => void {
    const start = performance.now();
    // A tool can hold the event loop past the execution timer.
    if (start >= this.started + this.executionMs + this.waited) {
      this.resumeExecution();
      this.signal.throwIfAborted();
    }
    const deadline = start + this.waitMs - this.waited;
    const message = `Timed out waiting for model output after ${this.waitMs / 1000}s`;
    this.arm(deadline, message);
    this.signal.throwIfAborted();
    const span = resolveCurrentSpan()?.createChildSpan({
      type: SpanType.GENERIC,
      name: 'model-wait',
    });
    let ended = false;
    return () => {
      if (ended) return;
      ended = true;
      const now = performance.now();
      this.waited += now - start;
      span?.end();
      if (now >= deadline) this.controller.abort(new Error(message));
      if (!this.signal.aborted) this.resumeExecution();
    };
  }

  private resumeExecution() {
    this.arm(
      this.started + this.executionMs + this.waited,
      `Timed out after ${Math.round(this.executionMs / 1000)}s`,
    );
  }

  private arm(deadline: number, message: string) {
    clearTimeout(this.timer);
    const wall = this.started + this.wallMs;
    if (wall < deadline) message = `Timed out after ${Math.round(this.wallMs / 1000)}s`;
    const remaining = Math.min(deadline, wall) - performance.now();
    const timeout = () => this.controller.abort(new Error(message));
    if (remaining <= 0) timeout();
    else this.timer = setTimeout(timeout, Math.ceil(remaining));
  }

  stop() {
    clearTimeout(this.timer);
  }
}
