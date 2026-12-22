import { Mastra } from '@mastra/core';
import { MastraStorageExporter, Observability } from '@mastra/observability';
import type { AnySpan, SpanOutputProcessor } from '@mastra/core/observability';
import { getStore } from './store';

// Tracing of internal agent runs. Mastra emits a span for the run and one for every
// model call and tool call inside it, but only through a Mastra container: an agent
// built on its own writes nothing. So every agent a run builds is registered with the
// single container held here, which carries the exporter that writes the spans into
// the store (Mastra's own `mastra_ai_spans` table, on the application database).
//
// Nothing else of the container is used: the agents are built per run from their
// stored configuration, so none is registered as a named agent of it.

let mastra: Mastra | null = null;
let knowledgeMastra: Mastra | null = null;

const knowledgeTraceFilter: SpanOutputProcessor = {
  name: 'knowledge-trace-filter',
  process(span?: AnySpan) {
    if (!span) return undefined;
    span.name = `knowledge-${span.type}`;
    span.input = undefined;
    span.output = undefined;
    span.inputPreview = '';
    span.outputPreview = '';
    span.errorPreview = '';
    span.errorInfo = span.errorInfo ? { message: 'Knowledge run failed' } : undefined;
    span.requestContext = undefined;
    span.tags = undefined;
    const metadata = span.metadata ?? {};
    span.metadata = Object.fromEntries(
      ['agentId', 'teamId', 'projectId', 'userId']
        .filter((key) => typeof metadata[key] === 'number' || typeof metadata[key] === 'string')
        .map((key) => [key, metadata[key]]),
    );
    const attributes = span.attributes as Record<string, unknown> | undefined;
    const usage = attributes?.usage as Record<string, unknown> | undefined;
    const details = usage?.inputDetails as Record<string, unknown> | undefined;
    span.attributes = {
      ...(typeof attributes?.provider === 'string' ? { provider: attributes.provider } : {}),
      ...(typeof attributes?.model === 'string' ? { model: attributes.model } : {}),
      ...(usage
        ? {
            usage: {
              ...(typeof usage.inputTokens === 'number' ? { inputTokens: usage.inputTokens } : {}),
              ...(typeof usage.outputTokens === 'number'
                ? { outputTokens: usage.outputTokens }
                : {}),
              inputDetails: {
                ...(typeof details?.cacheRead === 'number' ? { cacheRead: details.cacheRead } : {}),
                ...(typeof details?.cacheWrite === 'number'
                  ? { cacheWrite: details.cacheWrite }
                  : {}),
              },
            },
          }
        : {}),
    } as typeof span.attributes;
    return span;
  },
  async shutdown() {},
};

export function getKnowledgeMastra(): Mastra {
  if (!knowledgeMastra) {
    knowledgeMastra = new Mastra({
      storage: getStore(),
      logger: false,
      observability: new Observability({
        configs: {
          default: {
            serviceName: 'itsaplan-knowledge',
            exporters: [new MastraStorageExporter()],
            spanOutputProcessors: [knowledgeTraceFilter],
          },
        },
      }),
    });
  }
  return knowledgeMastra;
}

export function getMastra(): Mastra {
  if (!mastra) {
    mastra = new Mastra({
      storage: getStore(),
      observability: new Observability({
        configs: {
          default: {
            serviceName: 'itsaplan-agents',
            exporters: [new MastraStorageExporter()],
          },
        },
      }),
    });
  }
  return mastra;
}
