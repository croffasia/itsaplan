import { useEffect, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { AgentSchedule, AgentScheduleInput } from '@/lib/api/endpoints/agentSchedules';
import type { Project } from '@/lib/api/endpoints/projects';
import { ScheduleDialog } from '@/cloud';
import { useShell } from '@/context/shellContext';
import { useAgentCreateTeams } from '@/hooks/useAgentCreateTeams';
import { useAgentDirectory } from '@/hooks/useProjectAgents';
import AgentCreateButton from '@/components/common/agent-chat/AgentCreateButton';
import ProjectTitlePick from '@/components/common/fields/ProjectTitlePick';
import { Button } from '@/components/ui/button';
import { useCreateAgentSchedule, useUpdateAgentSchedule } from '@/services/agentSchedules.service';
import { SettingsScheduleProjectNotice } from './SettingsScheduleProjectNotice';

// A schedule created or changed under Home, in its own project. A new one is created in one of
// `projects`, those of the scope where the person may create schedules, picked in the dialog's
// header as a cycle's place is, starting at `initialProject`; an edited one stays in its project,
// the only one of `projects`.
// The project is loaded as the Shell's while the dialog is open, so the dialog reads its agents,
// columns and labels and the person's rights there as on its own page.
export default function SettingsScheduleHomeEditor({
  projects,
  initialProject,
  schedule,
  onClose,
}: {
  projects: Project[];
  initialProject: Project;
  schedule?: AgentSchedule;
  onClose: () => void;
}) {
  const t = useTranslations('settings.schedules');
  const tAgents = useTranslations('teams.agents');
  const [project, setProject] = useState(initialProject);
  const shell = useShell();
  const { focusProject } = shell;
  const focused = shell.project?.project.ref === project.ref ? shell.project : null;
  const agentsQuery = useAgentDirectory();
  const agents = focused ? agentsQuery.data : undefined;
  const createTeams = useAgentCreateTeams().filter((team) => team.id === project.teamId);
  const onCreate = createTeams.length > 0 ? shell.onCreateAgent : null;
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
        hint={onCreate ? t('noAgentsHint') : tAgents('emptyAsk')}
        action={onCreate && <AgentCreateButton teams={createTeams} onCreate={onCreate} />}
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
      teamId={project.teamId}
      scope={
        <ProjectTitlePick
          value={project}
          projects={projects}
          label={t('home.project')}
          onChange={setProject}
        />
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
