import { useTranslations } from 'next-intl';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { WidgetConfig } from '@/utils/dashboardWidgets';
import { projectLabel } from '@/utils/mergedProjects';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import WidgetSettingsField from './WidgetSettingsField';

const ALL = 'all';

// On a Home dashboard, whether a widget reads every project of the dashboard or one of them,
// of those with cycles on. Nothing on a project's own.
export default function WidgetProjectSelect({
  project,
  config,
  onConfigChange,
}: {
  project: ProjectDetail;
  config: WidgetConfig;
  onConfigChange: (config: WidgetConfig) => void;
}) {
  const t = useTranslations('dashboards');
  if (!project.merged) return null;
  const options = project.merged.projects
    .map((p) => p.project)
    .filter((p) => p.cyclesEnabled || p.id === config.projectId);
  const picked = options.some((p) => p.id === config.projectId) ? String(config.projectId) : ALL;
  return (
    <WidgetSettingsField label={t('settings.project')}>
      <Select
        value={picked}
        onValueChange={(v) => onConfigChange({ projectId: v === ALL ? undefined : Number(v) })}
      >
        <SelectTrigger size="sm" className="w-[220px]" aria-label={t('widgetProject')}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>{t('allProjects')}</SelectItem>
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
