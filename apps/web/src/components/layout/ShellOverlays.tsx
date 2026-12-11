'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { issuePath, projectPath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { createTargets, localDefaults, projectOfIssue } from '@/utils/mergedProjects';
import type { NewIssueDefaults } from '@/utils/project';
import { viewerCan } from '@/utils/permissions';
import type { useOverlays } from '@/hooks/useOverlays';
import IssueProjectProvider from '@/context/IssueProjectProvider';
import ChecklistGateDialog from '@/components/common/checklist-gate/ChecklistGateDialog';

// Every project page mounts the Shell, so these load on first open: a page that opens
// none of them does not download the editor and the pickers they carry.
const NewProjectModal = dynamic(() => import('@/components/layout/NewProjectModal'));
const InitiativeDialog = dynamic(() => import('@/components/common/overlay/InitiativeDialog'));
const NewIssueModal = dynamic(() => import('@/features/issue/components/create/NewIssueModal'));
const IssueDetail = dynamic(() => import('@/features/issue/components/detail/IssueDetail'));

// On a board, the projects a new issue may go to: the ones that take what its group or the
// board's filters set (a column, a type, a project…), else every one the person may create in.
function creatable(project: ProjectDetail, defaults: NewIssueDefaults | undefined) {
  const all = (project.merged?.projects ?? []).filter((p) => viewerCan(p, 'work_items', 'create'));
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
}: {
  project: ProjectDetail | null;
  projectKey: string | null;
  home: boolean;
  newProjectTeamId: number | undefined;
  overlays: ReturnType<typeof useOverlays>;
}) {
  const router = useRouter();
  const ws = useWorkspaceSlug();
  // On a board a new issue goes to the project picked in its dialog, until then the one its
  // group names, else the first of its choices.
  const [pickedProjectId, setPickedProjectId] = useState<number | null>(null);
  const choices = project ? creatable(project, overlays.newIssue?.defaults) : [];
  const newIssueTarget = project?.merged
    ? (choices.find((p) => p.project.id === pickedProjectId) ??
      choices.find((p) => p.project.id === overlays.newIssue?.defaults.projectId) ??
      choices[0] ??
      null)
    : project;
  const closeNewIssue = () => {
    overlays.setNewIssue(null);
    setPickedProjectId(null);
  };
  const openIssue = project?.issues.find((i) => i.id === overlays.openIssueId);
  const issueProject =
    project && openIssue ? projectOfIssue(project, openIssue.projectId) : project;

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
          onCreated={(created) => {
            overlays.setShowNewProject(false);
            router.push(projectPath(created.workspaceSlug, created.ref));
          }}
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
                ? localDefaults(project, newIssueTarget, overlays.newIssue.defaults)
                : overlays.newIssue.defaults
            }
            projectChoices={project.merged ? choices : undefined}
            onProjectChange={setPickedProjectId}
            onClose={closeNewIssue}
            onCreated={(created) => {
              overlays.newIssue?.onCreated?.(created);
              closeNewIssue();
            }}
          />
        </IssueProjectProvider>
      )}

      {issueProject && overlays.openIssueId != null && (
        <IssueProjectProvider project={issueProject}>
          <IssueDetail
            project={issueProject}
            // A project's own pages need not name it; the home pages span projects, so the panel
            // names the issue's.
            showProject={home}
            issueId={overlays.openIssueId}
            onClose={() => overlays.setOpenIssueId(null)}
            onExpand={(seq) => {
              // Prefer the number the panel loaded; fall back to the board issue.
              const n = seq ?? openIssue?.sequenceNumber ?? null;
              const ref = project?.merged ? issueProject.project.ref : projectKey;
              if (ref && n != null) router.push(issuePath(ws, ref, n));
              overlays.setOpenIssueId(null);
            }}
          />
        </IssueProjectProvider>
      )}
    </>
  );
}
