'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { issuePath, projectPath } from '@/utils/paths';
import { localDefaults, projectOfIssue } from '@/utils/mergedProjects';
import { viewerCan } from '@/utils/permissions';
import type { useOverlays } from '@/hooks/useOverlays';
import { closeProjectMove, useProjectMove } from '@/hooks/useProjectMove';
import IssueProjectProvider from '@/context/IssueProjectProvider';
import ChecklistGateDialog from '@/components/common/checklist-gate/ChecklistGateDialog';

// Every project page mounts the Shell, so these load on first open: a page that opens
// none of them does not download the editor and the pickers they carry.
const NewProjectModal = dynamic(() => import('@/components/layout/NewProjectModal'));
const InitiativeDialog = dynamic(() => import('@/components/common/overlay/InitiativeDialog'));
const NewIssueModal = dynamic(() => import('@/features/issue/components/create/NewIssueModal'));
const IssueDetail = dynamic(() => import('@/features/issue/components/detail/IssueDetail'));
const MoveIssueDialog = dynamic(
  () => import('@/features/issue/components/actions/MoveIssueDialog'),
);

const creatable = (project: ProjectDetail) =>
  (project.merged?.projects ?? []).filter((p) => viewerCan(p, 'work_items', 'create'));

// The project-level overlays the Shell mounts above its content. Each renders only
// while its overlay state says it is open.
export default function ShellOverlays({
  project,
  projectKey,
  newProjectTeamId,
  overlays,
}: {
  project: ProjectDetail | null;
  projectKey: string | null;
  newProjectTeamId: number | undefined;
  overlays: ReturnType<typeof useOverlays>;
}) {
  const router = useRouter();
  const projectMove = useProjectMove();
  // On the All projects board a new issue goes to the project picked in its dialog,
  // the one its group names until then.
  const [pickedProjectId, setPickedProjectId] = useState<number | null>(null);
  const choices = project ? creatable(project) : [];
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
          completed column shows as this dialog or as a toast. A merged board leaves the
          refusal to a toast. */}
      {project && !project.merged && <ChecklistGateDialog project={project} />}

      {projectMove && (
        <MoveIssueDialog
          key={projectMove.issue.id}
          project={projectMove.project}
          issue={projectMove.issue}
          drop={{ targets: projectMove.targets, column: projectMove.column }}
          onClose={closeProjectMove}
        />
      )}

      {newProjectTeamId != null && overlays.showNewProject && (
        <NewProjectModal
          teamId={newProjectTeamId}
          onClose={() => overlays.setShowNewProject(false)}
          onCreated={(key) => {
            overlays.setShowNewProject(false);
            router.push(projectPath(key));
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
            issueId={overlays.openIssueId}
            onClose={() => overlays.setOpenIssueId(null)}
            onExpand={(seq) => {
              // Prefer the number the panel loaded; fall back to the board issue.
              const n = seq ?? openIssue?.sequenceNumber ?? null;
              if (n != null) router.push(issuePath(issueProject.project.ref, n));
              overlays.setOpenIssueId(null);
            }}
          />
        </IssueProjectProvider>
      )}
    </>
  );
}
