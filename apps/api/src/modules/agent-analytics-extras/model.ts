import { t } from 'elysia';

const spend = {
  runs: t.Number(),
  inputTokens: t.Number(),
  outputTokens: t.Number(),
  cost: t.Nullable(t.Number({ description: 'USD; null when no model of it has a price.' })),
};

export const AgentAnalyticsExtrasResponse = t.Object({
  people: t.Array(t.Object({ userId: t.String(), name: t.String(), ...spend }), {
    description: 'Who the runs were for: the person in a chat, or who started a queued run.',
  }),
  triggers: t.Array(t.Object({ trigger: t.String(), ...spend }), {
    description: "What started the runs; 'chat' for a chat answer.",
  }),
  schedules: t.Array(t.Object({ scheduleId: t.Number(), name: t.String(), ...spend })),
  workflows: t.Array(t.Object({ workflowId: t.Number(), name: t.String(), ...spend }), {
    description: 'What the steps of each workflow spent; runs counts the steps run.',
  }),
  tools: t.Array(t.Object({ name: t.String(), calls: t.Number(), failed: t.Number() })),
  latency: t.Array(
    t.Object({ day: t.String(), p50Ms: t.Number(), p95Ms: t.Number(), runs: t.Number() }),
    { description: 'Run time per bucket: an hour for a one-day window, a day otherwise.' },
  ),
});
