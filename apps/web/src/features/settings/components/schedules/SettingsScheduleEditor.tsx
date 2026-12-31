import type { ProjectAgent } from '@/lib/api/endpoints/agents';
import type { AgentSchedule, AgentScheduleInput } from '@/lib/api/endpoints/agentSchedules';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { ScheduleDialog } from '@/cloud';
import { useCreateAgentSchedule, useUpdateAgentSchedule } from '@/services/agentSchedules.service';

// A schedule of the project created, or changed when `schedule` is given, on the project's own
// page.
export function SettingsScheduleEditor({
  project,
  agents,
  schedule,
  onClose,
}: {
  project: ProjectDetail;
  agents: ProjectAgent[];
  schedule?: AgentSchedule;
  onClose: () => void;
}) {
  const projectKey = project.project.ref;
  const create = useCreateAgentSchedule();
  const update = useUpdateAgentSchedule();

  async function save(value: AgentScheduleInput) {
    if (schedule) {
      await update.mutateAsync({ projectKey, id: schedule.id, patch: value });
    } else {
      await create.mutateAsync({ projectKey, input: value });
    }
    onClose();
  }

  return (
    <ScheduleDialog
      projectKey={projectKey}
      teamId={project.project.teamId}
      agents={agents}
      columns={project.columns}
      initial={schedule}
      saving={create.isPending || update.isPending}
      onSave={save}
      onClose={onClose}
    />
  );
}
