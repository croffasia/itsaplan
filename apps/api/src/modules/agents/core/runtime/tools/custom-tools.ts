import { createTool } from '@mastra/core/tools';
import { HttpError, errorAnswer } from '#shared/lib';
import type { RunnableTool } from '../../../tools/service';
import { errorMessage } from '../../helpers/errors';
import { actFor, type AgentWork } from '../../run-initiator';
import { extractJsonSchema } from './json-schema';
import { imageModelOutput } from './route-tools';

// Builds Mastra tools for the configured tools enabled on an agent. Each one already has
// its credential bound, so the model only supplies the call-time input. A name one of the
// agent's other tools has is left out, so a tool a team defines cannot stand in for one
// of the core's.
export function buildCustomTools(
  items: RunnableTool[],
  taken: Set<string>,
  work: AgentWork,
): Record<string, ReturnType<typeof createTool>> {
  const tools: Record<string, ReturnType<typeof createTool>> = {};
  for (const item of items) {
    if (taken.has(item.name)) continue;
    tools[item.name] = createTool({
      id: item.name,
      description: item.description,
      inputSchema: item.inputSchema,
      ...(extractJsonSchema(item.inputSchema) ? { strict: false } : {}),
      toModelOutput: item.images ? imageModelOutput : undefined,
      execute: async (input) => {
        if (item.effect) work.onWrite?.();
        try {
          return await actFor(work, () => item.run(input as Record<string, unknown>));
        } catch (err) {
          if (err instanceof HttpError) return { error: errorAnswer(undefined, err).body };
          // Surface the failure to the model as a result rather than aborting the run.
          return { error: errorMessage(err, 'Tool call failed') };
        }
      },
    });
  }
  return tools;
}
