import { t } from 'elysia';

export const ThreadSummaryResponse = t.Object({
  summary: t.String({ description: 'Markdown: the decision so far, open questions, who waits.' }),
  agentName: t.String({ description: 'The internal agent whose model wrote it.' }),
});
