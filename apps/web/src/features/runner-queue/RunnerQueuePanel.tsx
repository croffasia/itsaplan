'use client';

import type { RefObject } from 'react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { useIsMobile } from '@/hooks/use-mobile';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { useAccountPreferences, useUpdateAccountPreferences } from '@/services/preferences.service';
import ListColumn from '@/components/common/page/ListColumn';
import RunnerQueueEmpty from './components/RunnerQueueEmpty';
import RunnerQueueList from './components/RunnerQueueList';
import RunnerQueueNoRun from './components/RunnerQueueNoRun';
import RunnerQueuePanelBeside from './components/panel/RunnerQueuePanelBeside';
import RunnerQueuePanelRun, { type RunPlacement } from './components/panel/RunnerQueuePanelRun';
import { RunOpenerCtx } from './context/runOpenerContext';
import { useRunnerQueueList } from './hooks/useRunnerQueueList';
import { callerQueueScope, projectQueueScope } from './utils/queueScopes';

const RUN_MAX_W = 660;
// What a run takes at least to stand beside the list.
const RUN_MIN_W = 400;

// The project's agent runs in the side panel, or on the home page (no project) the runs of
// the workspace's projects where the user may read agents: the list, and the open run to the
// side of the panel, over the page, which leaves it `room`. A run stands in place of the list
// instead when the account prefers the compact view or there is no room for both. In full
// screen, `wide`, the list is a column and the run takes the rest of the screen.
export default function RunnerQueuePanel({
  panelRef,
  projectRef,
  wide,
  room,
  runId,
  onOpenRun,
}: {
  panelRef: RefObject<HTMLElement | null>;
  projectRef: string | null;
  wide: boolean;
  room: number;
  runId: number | null;
  onOpenRun: (runId: number | null) => void;
}) {
  const t = useTranslations('issue.agentRuns');
  const ws = useWorkspaceSlug();
  const scope = projectRef ? projectQueueScope(ws, projectRef) : callerQueueScope;
  const list = useRunnerQueueList(scope);
  const { agentRunsView } = useAccountPreferences();
  const updatePreferences = useUpdateAccountPreferences();
  const fits = !useIsMobile() && room >= RUN_MIN_W;
  let placement: RunPlacement = fits && agentRunsView === 'full' ? 'beside' : 'inPlace';
  if (wide) placement = 'page';
  const beside = placement === 'beside';

  // In the panel the run it already shows closes it, so its row puts it away again.
  const openRun = (id: number) => onOpenRun(!wide && id === runId ? null : id);

  if (list.blank && runId == null)
    return (
      <div className="flex min-h-0 flex-1 bg-rail">
        <RunnerQueueEmpty />
      </div>
    );

  const openedRun = runId != null && (
    <RunnerQueuePanelRun
      api={scope.api}
      runId={runId}
      placement={placement}
      onToggleView={
        fits && !wide
          ? () => updatePreferences.mutate({ agentRunsView: beside ? 'compact' : 'full' })
          : null
      }
      onClose={() => onOpenRun(null)}
    />
  );

  return (
    <RunOpenerCtx.Provider value={openRun}>
      {beside && openedRun && (
        <RunnerQueuePanelBeside
          panelRef={panelRef}
          width={Math.min(RUN_MAX_W, room)}
          onClose={() => onOpenRun(null)}
        >
          {openedRun}
        </RunnerQueuePanelBeside>
      )}
      {placement === 'inPlace' && openedRun}
      {/* Hidden rather than dropped behind a run: that is what keeps its filters and
          its scroll. */}
      <div className={cn('flex min-h-0 flex-1', placement === 'inPlace' && openedRun && 'hidden')}>
        <ListColumn
          storageKey="agentRuns:list:width"
          minWidth={384}
          resizeLabel={t('resizeList')}
          fill={!wide}
          className="bg-rail"
        >
          <RunnerQueueList scope={scope} list={list} selectedId={runId} />
        </ListColumn>
        {wide && (
          <div className="flex min-w-0 flex-1 flex-col">{openedRun || <RunnerQueueNoRun />}</div>
        )}
      </div>
    </RunOpenerCtx.Provider>
  );
}
