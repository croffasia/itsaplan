import { useTranslations } from 'next-intl';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { WidgetConfig } from '@/utils/dashboardWidgets';
import { projectFeatures } from '@/utils/projectFeatures';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import WidgetSettingsField from './WidgetSettingsField';

// What a widget counts: issues, or story points and estimated time where the dashboard's
// projects estimate in them. Time only where the widget can count it (`withMinutes`).
export default function WidgetMeasureSelect({
  project,
  config,
  withMinutes,
  onConfigChange,
}: {
  project: ProjectDetail;
  config: WidgetConfig;
  withMinutes?: boolean;
  onConfigChange: (config: WidgetConfig) => void;
}) {
  const t = useTranslations('dashboards.measures');
  const features = projectFeatures(project.project, project.merged != null);
  const measure = config.measure ?? 'issues';
  const offered: NonNullable<WidgetConfig['measure']>[] = [
    'issues',
    ...(features.pointsEstimate || measure === 'points' ? (['points'] as const) : []),
    ...(withMinutes && (features.timeEstimate || measure === 'minutes')
      ? (['minutes'] as const)
      : []),
  ];
  if (offered.length === 1) return null;
  return (
    <WidgetSettingsField label={t('label')}>
      <Select
        value={measure}
        onValueChange={(v) => onConfigChange({ measure: v as WidgetConfig['measure'] })}
      >
        <SelectTrigger size="sm" className="w-[150px]" aria-label={t('label')}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {offered.map((m) => (
            <SelectItem key={m} value={m}>
              {t(m)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </WidgetSettingsField>
  );
}
