import { useTranslations } from 'next-intl';
import type { WidgetSettingsProps } from '@/utils/dashboardWidgetKinds';
import type { WidgetConfig } from '@/utils/dashboardWidgets';
import { projectFeatures } from '@/utils/projectFeatures';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import WidgetMeasureSelect from './WidgetMeasureSelect';
import WidgetProjectSelect from './WidgetProjectSelect';
import WidgetSettingsField from './WidgetSettingsField';

const SOURCES = ['cycle', 'open'] as const;

// What the load counts: the issues of the running cycles or every open one, in issues,
// points or time, and on a Home dashboard the cycles of which projects.
export default function PeopleLoadWidgetSettings({
  widget,
  project,
  onConfigChange,
}: WidgetSettingsProps) {
  const t = useTranslations('dashboards.peopleLoad');
  const config = widget.config ?? {};
  const loadSource = config.loadSource ?? 'cycle';
  const cyclesOn = projectFeatures(project.project, project.merged != null).cycles;
  return (
    <>
      <WidgetSettingsField label={t('source')}>
        <Select
          value={loadSource}
          onValueChange={(v) => onConfigChange({ loadSource: v as WidgetConfig['loadSource'] })}
        >
          <SelectTrigger size="sm" className="w-[180px]" aria-label={t('source')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SOURCES.filter((s) => s === 'open' || cyclesOn || loadSource === s).map((s) => (
              <SelectItem key={s} value={s}>
                {t(`sources.${s}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </WidgetSettingsField>
      {loadSource === 'cycle' && (
        <WidgetProjectSelect project={project} config={config} onConfigChange={onConfigChange} />
      )}
      <WidgetMeasureSelect
        project={project}
        config={config}
        withMinutes
        onConfigChange={onConfigChange}
      />
    </>
  );
}
