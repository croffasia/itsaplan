import { useTranslations } from 'next-intl';
import type { WidgetConfig } from '@/utils/dashboardWidgets';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import WidgetSettingsField from './WidgetSettingsField';

const WEEK_OPTIONS = [4, 8, 12, 26];

// The number of weeks the chart covers.
export default function ThroughputWidgetSettings({
  config,
  onConfigChange,
}: {
  config: WidgetConfig;
  onConfigChange: (config: WidgetConfig) => void;
}) {
  const t = useTranslations('dashboards');
  const weeks = config.weeks ?? 12;
  return (
    <WidgetSettingsField label={t('settings.period')}>
      <Select value={String(weeks)} onValueChange={(v) => onConfigChange({ weeks: Number(v) })}>
        <SelectTrigger size="sm" className="w-[130px]" aria-label={t('settings.period')}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {WEEK_OPTIONS.map((w) => (
            <SelectItem key={w} value={String(w)}>
              {t('throughput.lastWeeks', { weeks: w })}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </WidgetSettingsField>
  );
}
