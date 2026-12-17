import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { AgentSchedule, AgentScheduleInput } from '@/lib/api/endpoints/agentSchedules';
import type { Project } from '@/lib/api/endpoints/projects';
import { ScheduleDialog } from '@/cloud';
import { useShell } from '@/context/shellContext';
import { useAgentDirectory } from '@/hooks/useProjectAgents';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { aiAgentsPath } from '@/utils/paths';
import { Button } from '@/components/ui/button';
import { useCreateAgentSchedule, useUpdateAgentSchedule } from '@/services/agentSchedules.service';
import { SettingsScheduleProjectNotice } from './SettingsScheduleProjectNotice';
import { SettingsProjectPick } from '../SettingsProjectPick';

// A schedule created or changed under Home, in its own project. A new one is created in one of
// `projects`, those of the scope where the person may create schedules, picked in the dialog's
// title as a cycle's place is, starting at `initialProject`; an edited one stays in its project.
// The project is loaded as the Shell's while the dialog is open, so the dialog reads its agents,
// columns and labels and the person's rights there as on its own page.
export default function SettingsScheduleHomeEditor({
  projects,
  initialProject,
  schedule,
  canEdit,
  onClose,
}: {
  projects: Project[];
  initialProject: Project;
  schedule?: AgentSchedule;
  // Whether the person edits the schedules of a project, which offers to add an agent to one
  // that has none.
  canEdit: (project: Project) => boolean;
  onClose: () => void;
}) {
  const t = useTranslations('settings.schedules');
  const ws = useWorkspaceSlug();
  const [project, setProject] = useState(initialProject);
  const shell = useShell();
  const { focusProject } = shell;
  const focused = shell.project?.project.ref === project.ref ? shell.project : null;
  const agentsQuery = useAgentDirectory();
  const agents = focused ? agentsQuery.data : undefined;
  const create = useCreateAgentSchedule();
  const update = useUpdateAgentSchedule();

  useEffect(() => {
    focusProject(project.ref);
    return () => focusProject(null);
  }, [project.ref, focusProject]);

  const failed = focused != null && agentsQuery.isError;
  // An edited schedule waits for its project, so it never opens on another project's agents. A new
  // one opens at once and takes the agents and columns once its project arrives; until then it
  // cannot be created.
  if (schedule && !agents && !failed) return null;

  // A project with no agent, or whose agents did not load, shows so inside the dialog, so a new
  // schedule keeps what was written while another project is picked.
  function notice(): ReactNode {
    if (failed) {
      return (
        <SettingsScheduleProjectNotice
          title={t('loadFailed')}
          hint={t('loadFailedHint')}
          action={
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void agentsQuery.refetch()}
            >
              {t('tryAgain')}
            </Button>
          }
        />
      );
    }
    if (agents?.length !== 0) return null;
    return (
      <SettingsScheduleProjectNotice
        title={t('noAgents')}
        hint={t('noAgentsHint')}
        action={
          canEdit(project) && (
            <Button size="sm" asChild>
              <Link href={aiAgentsPath(ws, project.ref)}>{t('createAgent')}</Link>
            </Button>
          )
        }
      />
    );
  }

  async function save(value: AgentScheduleInput) {
    if (schedule) {
      await update.mutateAsync({ projectKey: project.ref, id: schedule.id, patch: value });
    } else {
      await create.mutateAsync({ projectKey: project.ref, input: value });
    }
    onClose();
  }

  return (
    <ScheduleDialog
      projectKey={project.ref}
      scope={
        schedule ? undefined : (
          <SettingsProjectPick
            value={project}
            projects={projects}
            label={t('home.project')}
            onChange={setProject}
          />
        )
      }
      notice={notice()}
      agents={agents ?? []}
      columns={focused?.columns ?? []}
      initial={schedule}
      saving={create.isPending || update.isPending}
      onSave={save}
      onClose={onClose}
    />
  );
}
