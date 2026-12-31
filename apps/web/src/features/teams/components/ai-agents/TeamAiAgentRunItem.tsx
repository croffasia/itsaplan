import AgentRunTraceSteps from '@/components/common/agent-runs/AgentRunTraceSteps';
import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { AgentRun } from '@/lib/api/endpoints/agents';
import RelativeTime from '@/components/common/RelativeTime';
import { formatDateTime } from '@/utils/dates';
import { AgentContextSize } from '@/components/common/agent-chat/AgentContextSize';
import AgentRunBlock from '@/components/common/agent-runs/AgentRunBlock';
import TeamAiAgentRunStatus from './TeamAiAgentRunStatus';

function runSubject(
  r: AgentRun,
  t: ReturnType<typeof useTranslations<'teams.agents'>>,
  tRuns: ReturnType<typeof useTranslations<'issue.agentRuns'>>,
): string {
  if (r.documentId != null) {
    return [t('documentTask'), r.documentTitle?.trim()].filter(Boolean).join(' · ');
  }
  if (r.initiativeId != null) {
    return [t('initiativeTask'), r.initiativeTitle].filter(Boolean).join(' · ');
  }
  if (r.issueId == null) {
    if (r.trigger === 'api') return t('apiTask');
    if (r.trigger === 'manual') return t('manualTask');
    // The run after an approval names no issue when its task had none or the issue moved away.
    return r.trigger === 'schedule' ? t('scheduledTask') : tRuns(`triggers.${r.trigger}`);
  }
  if (!r.issueIdentifier) return `#${r.issueId}`;
  return `${r.issueIdentifier}${r.issueTitle ? ` · ${r.issueTitle}` : ''}`;
}

// Worded as on the runner queue page.
function queueDetail(r: AgentRun, t: ReturnType<typeof useTranslations<'issue.agentRuns'>>) {
  const parts: string[] = [];
  if (r.attempts > 0) parts.push(t('attempts', { count: r.attempts }));
  if (new Date(r.nextAttemptAt) > new Date()) {
    const time = formatDateTime(r.nextAttemptAt);
    parts.push(r.lastError ? t('retryAt', { time }) : t('startsAt', { time }));
  }
  return parts.length > 0 ? parts.join(' · ') : t('queuedHint');
}

export default function TeamAiAgentRunItem({
  run: r,
  external,
}: {
  run: AgentRun;
  external: boolean;
}) {
  const t = useTranslations('teams.agents');
  const tRuns = useTranslations('issue.agentRuns');
  const [open, setOpen] = useState(false);
  const subject = runSubject(r, t, tRuns);
  const outcome = r.status === 'failed' ? (r.lastError ?? t('failed')) : '';
  return (
    <div>
      <button
        type="button"
        className="flex w-full items-center gap-2 px-4 py-2.5 text-start text-xs hover:bg-accent/50"
        onClick={() => setOpen((v) => !v)}
      >
        {open ? (
          <ChevronDown className="size-3.5 shrink-0" />
        ) : (
          <ChevronRight className="size-3.5 shrink-0" />
        )}
        <TeamAiAgentRunStatus status={r.executionState} />
        {(r.issueId != null || r.documentId != null) && (
          <span className="shrink-0 text-muted-foreground">{tRuns(`triggers.${r.trigger}`)}</span>
        )}
        <span className="truncate font-medium">{subject}</span>
        {r.attempts > 1 && (
          <span className="shrink-0 text-muted-foreground">
            · {tRuns('attempts', { count: r.attempts })}
          </span>
        )}
        <span className="ms-auto flex shrink-0 items-center gap-4">
          <span className="w-12 text-end">
            {r.contextTokens !== undefined && <AgentContextSize tokens={r.contextTokens} />}
          </span>
          <RelativeTime value={r.createdAt} className="text-muted-foreground" />
        </span>
      </button>
      {open && (
        <div className="space-y-3 px-4 pb-3">
          <AgentRunBlock label={t('task')} value={r.prompt} />
          {r.status === 'failed' && r.lastError && (
            <AgentRunBlock label={t('error')} value={r.lastError} />
          )}
          {r.output && <AgentRunBlock label={t('result')} value={r.output} />}
          {r.executionState === 'queued' && (
            <AgentRunBlock label={t('queue')} value={queueDetail(r, tRuns)} />
          )}
          <AgentRunTraceSteps run={{ ...r, kind: external ? 'external' : 'internal' }} />
          {outcome && <p className="text-xs text-muted-foreground">{outcome}</p>}
        </div>
      )}
    </div>
  );
}
