import { t } from 'elysia';
import { BUDGET_SCOPES } from './service';

const usd = t.Number({ minimum: 0, maximum: 1_000_000, description: 'USD per calendar month.' });

const budget = t.Object({
  scope: t.UnionEnum([...BUDGET_SCOPES]),
  targetId: t.String({
    minLength: 1,
    maxLength: 64,
    description: 'The team or project id, or the user id.',
  }),
  limitUsd: usd,
});

export const AgentBudgetsBody = t.Object({
  workspaceLimitUsd: t.Nullable(usd),
  budgets: t.Array(budget, { maxItems: 500 }),
});

export const AgentBudgetsResponse = t.Object({
  from: t.String({ description: 'The start of the UTC month the spend is counted from.' }),
  to: t.String(),
  workspace: t.Object({
    limitUsd: t.Nullable(t.Number()),
    spentUsd: t.Number(),
    forecastUsd: t.Number({ description: 'What the month comes to at its current pace.' }),
  }),
  budgets: t.Array(
    t.Object({
      scope: t.UnionEnum([...BUDGET_SCOPES]),
      targetId: t.String(),
      limitUsd: t.Number(),
      name: t.String(),
      spentUsd: t.Number(),
    }),
  ),
  candidates: t.Object({
    teams: t.Array(t.Object({ id: t.Number(), name: t.String() })),
    projects: t.Array(t.Object({ id: t.Number(), name: t.String(), teamName: t.String() })),
    people: t.Array(t.Object({ id: t.String(), name: t.String() })),
  }),
});
