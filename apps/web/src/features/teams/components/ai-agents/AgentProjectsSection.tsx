import { FolderKanban } from 'lucide-react';
import type { TeamProjectOption } from '@/lib/api/endpoints/teams';
import type { AgentFormValue } from '../../utils/agentForm';
import { Checkbox } from '@/components/ui/checkbox';
import { AgentEmptyNotice } from './AgentEmptyNotice';
import { TeamFormSection } from '../TeamFormSection';
import { useTranslations } from 'next-intl';

// The projects of the team the agent works in. Membership is what lets its key reach a
// project, so this is where an operator attaches and detaches one; an agent with none
// authenticates and reaches nothing.
export default function AgentProjectsSection({
  open,
  onOpenChange,
  value,
  onChange,
  projects,
  joinsNewProjects,
  onJoinsNewProjectsChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: AgentFormValue;
  onChange: (patch: Partial<AgentFormValue>) => void;
  projects: TeamProjectOption[];
  joinsNewProjects: boolean;
  // Undefined for a member who cannot change the team's defaults; the checkbox is hidden.
  onJoinsNewProjectsChange?: (on: boolean) => void;
}) {
  const t = useTranslations('teams.agents');

  function toggle(id: number, on: boolean) {
    onChange({
      projectIds: on ? [...value.projectIds, id] : value.projectIds.filter((x) => x !== id),
    });
  }

  return (
    <TeamFormSection
      open={open}
      onOpenChange={onOpenChange}
      icon={FolderKanban}
      title={t('projects')}
      hint={t('projectsHint')}
      headerRight={
        projects.length > 0 ? `${value.projectIds.length} / ${projects.length}` : undefined
      }
    >
      {onJoinsNewProjectsChange && (
        <label className="flex cursor-pointer items-center gap-3 border-b border-border/60 px-2 pb-4">
          <Checkbox
            checked={joinsNewProjects}
            onCheckedChange={(v) => onJoinsNewProjectsChange(v === true)}
          />
          <span>
            <span className="text-sm">{t('joinNewProjects')}</span>
            <span className="block text-xs text-muted-foreground">{t('joinNewProjectsHint')}</span>
          </span>
        </label>
      )}
      {projects.length === 0 ? (
        <AgentEmptyNotice icon={FolderKanban} title={t('noProjects')} hint={t('noProjectsHint')} />
      ) : (
        <div className="space-y-1">
          {value.projectIds.length === 0 && (
            <p className="ps-2 pb-1 text-xs text-muted-foreground">{t('noProjectsOn')}</p>
          )}
          {projects.map((project) => (
            <label
              key={project.id}
              className="flex min-h-9 cursor-pointer items-center gap-3 rounded-md px-2 py-1 hover:bg-muted/50"
            >
              <Checkbox
                checked={value.projectIds.includes(project.id)}
                onCheckedChange={(on) => toggle(project.id, on === true)}
              />
              <span className="min-w-0 flex-1">
                <span dir="auto" className="block truncate text-sm">
                  {project.name}
                </span>
                {project.description && (
                  <span dir="auto" className="block truncate text-xs text-muted-foreground">
                    {project.description}
                  </span>
                )}
              </span>
              <span dir="ltr" className="shrink-0 text-xs text-muted-foreground">
                {project.key}
              </span>
            </label>
          ))}
        </div>
      )}
    </TeamFormSection>
  );
}
