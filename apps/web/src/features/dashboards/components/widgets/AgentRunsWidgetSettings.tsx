import { useTranslations } from 'next-intl';
import type { WidgetConfig } from '@/utils/dashboardWidgets';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { STATUS_FILTER } from './AgentRunsWidget';
import LimitSelect from './LimitSelect';
import WidgetSettingsField from './WidgetSettingsField';

// The run status filter and the row count.
export default function AgentRunsWidgetSettings({
  config,
  onConfigChange,
}: {
  config: WidgetConfig;
  onConfigChange: (config: WidgetConfig) => void;
}) {
  const t = useTranslations('dashboards.agentRuns');
  const tDashboards = useTranslations('dashboards');
  const status = config.runStatus ?? null;
  const limit = config.limit ?? 20;
  return (
    <>
      <WidgetSettingsField label={tDashboards('settings.status')}>
        <Select
          value={status ?? 'all'}
          onValueChange={(v) =>
            onConfigChange({ runStatus: v === 'all' ? null : (v as WidgetConfig['runStatus']) })
          }
        >
          <SelectTrigger
            size="sm"
            className="w-[130px]"
            aria-label={tDashboards('settings.status')}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {STATUS_FILTER.map((option) => (
              <SelectItem key={option} value={option}>
                {t(`filters.${option}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </WidgetSettingsField>
      <LimitSelect value={limit} onChange={(next) => onConfigChange({ limit: next })} />
    </>
  );
}
