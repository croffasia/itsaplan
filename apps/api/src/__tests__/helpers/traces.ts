import { TracingEventType, type AnyExportedSpan, type SpanType } from '@mastra/core/observability';
import { TraceExporter } from '#modules/agents/core/runtime/trace-exporter';

// A finished span as a test describes it. The root carries the metadata a run puts on it
// (see prepareRun in agents/core/runtime/index.ts).
export interface SeededSpan {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  name: string;
  spanType: SpanType;
  startedAt: Date;
  endedAt?: Date;
  input?: unknown;
  output?: unknown;
  error?: { message: string };
  attributes?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

// Records finished spans the way an agent's run does: through the exporter Mastra hands
// them to, in the order given, so a root goes before its children.
export async function recordSpans(...spans: SeededSpan[]): Promise<void> {
  const exporter = new TraceExporter();
  for (const span of spans) {
    const exportedSpan = {
      id: span.spanId,
      traceId: span.traceId,
      parentSpanId: span.parentSpanId,
      name: span.name,
      type: span.spanType,
      startTime: span.startedAt,
      endTime: span.endedAt,
      input: span.input,
      output: span.output,
      errorInfo: span.error,
      attributes: span.attributes,
      metadata: span.metadata,
      isEvent: false,
      isRootSpan: span.parentSpanId == null,
    } as AnyExportedSpan;
    await exporter.exportTracingEvent({ type: TracingEventType.SPAN_ENDED, exportedSpan });
  }
  await exporter.flush();
}
