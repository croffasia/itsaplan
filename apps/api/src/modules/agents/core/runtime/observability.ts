import { Mastra } from '@mastra/core';
import { Observability } from '@mastra/observability';
import { getStore } from './store';
import { TraceExporter } from './trace-exporter';

// Tracing of internal agent runs. Mastra emits a span for the run and one for every
// model call and tool call inside it, but only through a Mastra container: an agent
// built on its own writes nothing. So every agent a run builds is registered with the
// single container held here, which carries the exporter that writes the spans into
// agent_trace and agent_trace_span.
//
// Nothing else of the container is used: the agents are built per run from their
// stored configuration, so none is registered as a named agent of it.

let mastra: Mastra | null = null;

export function getMastra(): Mastra {
  if (!mastra) {
    mastra = new Mastra({
      storage: getStore(),
      observability: new Observability({
        configs: {
          default: {
            serviceName: 'itsaplan-agents',
            exporters: [new TraceExporter()],
          },
        },
      }),
    });
  }
  return mastra;
}
