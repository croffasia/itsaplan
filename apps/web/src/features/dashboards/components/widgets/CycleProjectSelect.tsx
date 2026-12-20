import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import type { WidgetConfig } from '@/utils/dashboardWidgets';
import { projectLabel } from '@/utils/mergedProjects';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cycleProject } from '../../utils/cycleProject';
import WidgetSettingsField from './WidgetSettingsField';

// On a Home dashboard, the project whose cycles the widget shows. Nothing on a project's own.
export default function CycleProjectSelect({
  config,
  onConfigChange,
}: {
  config: WidgetConfig;
  onConfigChange: (config: WidgetConfig) => void;
}) {
  const t = useTranslations('nav');
  const tDashboards = useTranslations('dashboards');
  const { project } = useShell();
  if (!project?.merged) return null;
  const shown = cycleProject(project, config.projectId).project;
  const options = project.merged.projects
    .map((p) => p.project)
    .filter((p) => p.cyclesEnabled || p.id === shown.id);
  return (
    <WidgetSettingsField label={tDashboards('settings.project')}>
      <Select
        value={String(shown.id)}
        onValueChange={(v) => onConfigChange({ projectId: Number(v) })}
      >
        <SelectTrigger size="sm" className="w-[220px]" aria-label={t('project')}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((p) => (
            <SelectItem key={p.id} value={String(p.id)}>
              <span dir="auto">{projectLabel(p)}</span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </WidgetSettingsField>
  );
}
