'use client';

import { useEffect, useState, type RefObject } from 'react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { issuePath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { usePersistedWidth } from '@/hooks/usePersistedWidth';
import { useIssuePanelSteps } from '@/hooks/useIssuePanelSteps';
import { useIssuePanelTrail } from '@/hooks/useIssuePanelTrail';
import { useIssueQuery } from '@/services/issues.service';
import { createTargets, localDefaults } from '@/utils/mergedProjects';
import type { NewIssueDefaults } from '@/utils/project';
import { viewerCan } from '@/utils/permissions';
import type { useOverlays } from '@/hooks/useOverlays';
import type { NewIssueDraft } from '@/features/issue/components/create/NewIssueModal';
import IssueProjectProvider from '@/context/IssueProjectProvider';
import { IssuePanelOpenerCtx } from '@/context/issuePanelContext';
import ChecklistGateDialog from '@/components/common/checklist-gate/ChecklistGateDialog';

// Every project page mounts the Shell, so these load on first open: a page that opens
// none of them does not download the editor and the pickers they carry.
const NewProjectModal = dynamic(() => import('@/components/layout/NewProjectModal'));
const InitiativeDialog = dynamic(() => import('@/components/common/overlay/InitiativeDialog'));
const NewIssueModal = dynamic(() => import('@/features/issue/components/create/NewIssueModal'));
const IssueDetail = dynamic(() => import('@/features/issue/components/detail/IssueDetail'));
const IssueDetailDialog = dynamic(
  () => import('@/features/issue/components/detail/IssueDetailDialog'),
);

// The issue side panel's width: one for every project, so a width the person picks holds
// wherever they open an issue.
const ISSUE_PANEL_W = { key: 'issue-panel:width', initial: 720, min: 560, max: 1280 };

// The issue's own project on the page: the page's project, or one of a board's. Null for
// an issue of another project, which the panel does not show over this page.
function pageProjectOf(
  project: ProjectDetail,
  holdsIssue: (one: ProjectDetail) => boolean,
): ProjectDetail | null {
  if (project.merged) return project.merged.projects.find(holdsIssue) ?? null;
  return holdsIssue(project) ? project : null;
}

// On a board, the projects a new issue may go to: the ones that take what its group or the
// board's filters set (a column, a type, a project…), else every one the person may create in.
function creatable(project: ProjectDetail, defaults: NewIssueDefaults | undefined) {
  const all = (project.merged?.projects ?? []).filter((p) => viewerCan(p, 'work_items', 'create'));
  // A subtask must stay in its parent's project even if a board filter has no match there.
  if (defaults?.parentId != null) return all.filter((p) => p.project.id === defaults.projectId);
  const fitting = defaults ? createTargets(project, defaults, all) : all;
  return fitting.length > 0 ? fitting : all;
}

// The project-level overlays the Shell mounts above its content. Each renders only
// while its overlay state says it is open.
export default function ShellOverlays({
  project,
  projectKey,
  home,
  newProjectTeamId,
  overlays,
  issueOrder,
  namedProjectKey,
  onNameIssueProject,
}: {
  project: ProjectDetail | null;
  projectKey: string | null;
  home: boolean;
  newProjectTeamId: number | undefined;
  overlays: ReturnType<typeof useOverlays>;
  // The order the layout behind the panel shows its issues in.
  issueOrder: RefObject<readonly number[]>;
  // The project the opener of the panel's issue named, kept by the Shell.
  namedProjectKey: string | null;
  onNameIssueProject: (issueId: number, projectRef: string) => void;
}) {
  const router = useRouter();
  const ws = useWorkspaceSlug();
  // Held here and not in the panel, which mounts again for each issue it shows.
  const panelWidth = usePersistedWidth(
    ISSUE_PANEL_W.key,
    ISSUE_PANEL_W.initial,
    ISSUE_PANEL_W.min,
    ISSUE_PANEL_W.max,
  );
  // On a board a new issue goes to the project picked in its dialog, until then the one its
  // group names, else the first of its choices. What is written so far goes along.
  const [picked, setPicked] = useState<{ projectId: number; written: NewIssueDraft } | null>(null);
  const t = useTranslations('issue.create');
  const parentId = overlays.newIssue?.defaults.parentId;
  const parent = parentId != null ? project?.issues.find((i) => i.id === parentId) : undefined;
  const choices = project ? creatable(project, overlays.newIssue?.defaults) : [];
  const newIssueTarget = project?.merged
    ? (choices.find((p) => p.project.id === picked?.projectId) ??
      choices.find((p) => p.project.id === overlays.newIssue?.defaults.projectId) ??
      choices[0] ??
      null)
    : project;
  const closeNewIssue = () => {
    overlays.setNewIssue(null);
    setPicked(null);
  };
  // The project of the panel's issue: from its card on the board, else as its opener named it
  // (an archived issue has no card), else from the issue once it loads.
  const { openIssueId, setOpenIssueId } = overlays;
  const boardIssue = project?.issues.find((i) => i.id === openIssueId);
  const lookup = useIssueQuery(boardIssue || namedProjectKey ? null : openIssueId);
  const issueProjectId = boardIssue?.projectId ?? lookup.data?.projectId;
  let issueProject: ProjectDetail | null = null;
  if (project && issueProjectId !== undefined)
    issueProject = pageProjectOf(project, (one) => one.project.id === issueProjectId);
  else if (project && namedProjectKey)
    issueProject = pageProjectOf(project, (one) => one.project.ref === namedProjectKey);
  const known = issueProjectId !== undefined || namedProjectKey != null;
  // An address naming an issue the person cannot read, or on a project page one that is not on
  // it (moved to another project), closes the panel and leaves no history entry to come back to.
  const dropped = lookup.isError || (!home && !!project && known && !issueProject);
  useEffect(() => {
    if (dropped) setOpenIssueId(null, { replace: true });
  }, [dropped, setOpenIssueId]);

  const trail = useIssuePanelTrail(openIssueId);
  const openRelated = (issueId: number) => {
    if (!issueProject || issueId === openIssueId) return;
    onNameIssueProject(issueId, issueProject.project.ref);
    trail.leaving(issueId);
    setOpenIssueId(issueId);
  };
  useIssuePanelSteps(issueOrder, issueProject ? openIssueId : null, setOpenIssueId);

  const detailProps = issueProject &&
    openIssueId != null && {
      project: issueProject,
      // A project's own pages need not name it; the home pages span projects, so the panel
      // names the issue's.
      showProject: home,
      issueId: openIssueId,
      onClose: () => setOpenIssueId(null),
      onBack: trail.back,
      onExpand: (seq: number | null) => {
        // Prefer the number the panel loaded; fall back to the board issue. The page
        // has no ?issue=, so the panel closes as it opens.
        const n = seq ?? boardIssue?.sequenceNumber ?? null;
        if (n != null) router.push(issuePath(ws, issueProject.project.ref, n));
      },
    };

  return (
    <>
      {/* Always mounted on a project page: it decides whether a refused move into a
          completed column shows as this dialog or as a toast. A board leaves the refusal
          to a toast. */}
      {project && !project.merged && <ChecklistGateDialog project={project} />}

      {newProjectTeamId != null && overlays.showNewProject && (
        <NewProjectModal
          teamId={newProjectTeamId}
          onClose={() => overlays.setShowNewProject(false)}
        />
      )}

      {projectKey && overlays.showNewInitiative && (
        <InitiativeDialog
          projectKey={projectKey}
          onClose={() => overlays.setShowNewInitiative(false)}
        />
      )}

      {project && newIssueTarget && overlays.newIssue != null && (
        <IssueProjectProvider project={newIssueTarget}>
          <NewIssueModal
            key={newIssueTarget.project.id}
            project={newIssueTarget}
            defaults={
              project.merged
                ? {
                    ...localDefaults(project, newIssueTarget, overlays.newIssue.defaults),
                    ...(picked && {
                      title: picked.written.title,
                      description: picked.written.description,
                    }),
                  }
                : overlays.newIssue.defaults
            }
            heading={parent && t('subtaskTitle', { issue: parent.identifier })}
            initialFiles={picked?.written.files}
            initialFileUrls={picked?.written.fileUrls}
            projectChoices={project.merged ? choices.map((p) => p.project) : undefined}
            onProjectChange={(projectId, written) => setPicked({ projectId, written })}
            onClose={closeNewIssue}
            onCreated={(created) => {
              overlays.newIssue?.onCreated?.(created);
              closeNewIssue();
            }}
          />
        </IssueProjectProvider>
      )}

      {detailProps && (
        <IssueProjectProvider project={detailProps.project}>
          <IssuePanelOpenerCtx.Provider value={openRelated}>
            {overlays.issueInDialog ? (
              <IssueDetailDialog {...detailProps} />
            ) : (
              <IssueDetail
                // One panel per issue, so another issue opens at the top with nothing of the last.
                key={openIssueId}
                {...detailProps}
                width={panelWidth.width}
                onWidthChange={panelWidth.setWidth}
                onWidthReset={() => panelWidth.setWidth(ISSUE_PANEL_W.initial)}
              />
            )}
          </IssuePanelOpenerCtx.Provider>
        </IssueProjectProvider>
      )}
    </>
  );
}
