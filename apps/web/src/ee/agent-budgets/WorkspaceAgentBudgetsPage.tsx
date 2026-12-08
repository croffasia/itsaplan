'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import SectionPageView from '@/components/common/page/SectionPageView';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { useWorkspaceQuery } from '@/services/workspaces.service';
import BudgetAdd from './BudgetAdd';
import BudgetFigures from './BudgetFigures';
import BudgetRow from './BudgetRow';
import { useAgentBudgets, useSetAgentBudgets, type AgentBudgets } from './useAgentBudgets';

type Draft = { workspaceLimit: string; budgets: AgentBudgets['budgets'] };

function draftOf(data: AgentBudgets): Draft {
  return {
    workspaceLimit: data.workspace.limitUsd == null ? '' : String(data.workspace.limitUsd),
    budgets: data.budgets,
  };
}

// The month's limits; the owner edits them and saves them together.
export default function WorkspaceAgentBudgetsPage({ workspaceId }: { workspaceId: number }) {
  const t = useTranslations('sections.previews.agentBudgets');
  const tz = useTranslations('zuna.agentBudgets');
  const { data } = useAgentBudgets(workspaceId);
  const owner = useWorkspaceQuery(workspaceId).data?.role === 'owner';
  const save = useSetAgentBudgets(workspaceId);
  const [draft, setDraft] = useState<Draft | null>(null);
  useEffect(() => {
    if (data) setDraft(draftOf(data));
  }, [data]);

  if (!data || !draft) {
    return (
      <SectionPageView title={t('title')} description={t('description')} wide>
        <Skeleton className="h-64 w-full" />
      </SectionPageView>
    );
  }

  const taken = new Set(draft.budgets.map((budget) => `${budget.scope}:${budget.targetId}`));

  function submit() {
    save.mutate(
      {
        workspaceLimitUsd: draft!.workspaceLimit === '' ? null : Number(draft!.workspaceLimit),
        budgets: draft!.budgets.map(({ scope, targetId, limitUsd }) => ({
          scope,
          targetId,
          limitUsd,
        })),
      },
      { onSuccess: () => toast.success(tz('saved')) },
    );
  }

  return (
    <SectionPageView
      title={t('title')}
      description={t('description')}
      wide
      actions={
        owner && (
          <Button disabled={save.isPending} onClick={submit}>
            {tz('save')}
          </Button>
        )
      }
    >
      <div className="flex flex-col gap-10">
        <section className="flex flex-col gap-5">
          <header className="flex flex-wrap items-baseline gap-x-3 border-b pb-3">
            <h2 className="text-base font-semibold">{t('workspace')}</h2>
            <span className="text-xs text-muted-foreground">{tz('month')}</span>
          </header>
          <BudgetFigures workspace={data.workspace} />
          {owner && (
            <div className="space-y-1.5 sm:max-w-xs">
              <Label htmlFor="workspace-budget">{tz('workspaceLimit')}</Label>
              <Input
                id="workspace-budget"
                type="number"
                min={0}
                step="0.01"
                placeholder={tz('noLimit')}
                value={draft.workspaceLimit}
                onChange={(e) => setDraft({ ...draft, workspaceLimit: e.target.value })}
              />
            </div>
          )}
        </section>
        <section className="flex flex-col">
          <h2 className="mb-2 text-base font-semibold">{t('list')}</h2>
          {draft.budgets.length === 0 && (
            <p className="py-4 text-sm text-muted-foreground">{tz('none')}</p>
          )}
          {draft.budgets.map((budget, index) => (
            <BudgetRow
              key={`${budget.scope}:${budget.targetId}`}
              budget={budget}
              editable={owner}
              onLimit={(limitUsd) =>
                setDraft({
                  ...draft,
                  budgets: draft.budgets.map((entry, at) =>
                    at === index ? { ...entry, limitUsd } : entry,
                  ),
                })
              }
              onRemove={() =>
                setDraft({ ...draft, budgets: draft.budgets.filter((_, at) => at !== index) })
              }
            />
          ))}
          {owner && (
            <BudgetAdd
              candidates={data.candidates}
              taken={taken}
              onAdd={(budget) =>
                setDraft({
                  ...draft,
                  budgets: [
                    ...draft.budgets,
                    {
                      ...budget,
                      name: nameOf(data, budget),
                      spentUsd: 0,
                    },
                  ],
                })
              }
            />
          )}
          {!owner && <p className="pt-3 text-xs text-muted-foreground">{tz('ownerOnly')}</p>}
        </section>
      </div>
    </SectionPageView>
  );
}

function nameOf(data: AgentBudgets, budget: { scope: string; targetId: string }): string {
  const { teams, projects, people } = data.candidates;
  if (budget.scope === 'team')
    return teams.find((team) => String(team.id) === budget.targetId)?.name ?? '';
  if (budget.scope === 'project') {
    return projects.find((project) => String(project.id) === budget.targetId)?.name ?? '';
  }
  return people.find((person) => person.id === budget.targetId)?.name ?? '';
}
