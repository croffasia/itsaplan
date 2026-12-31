import { useTranslations } from 'next-intl';
import type { WidgetSettingsProps } from '@/utils/dashboardWidgetKinds';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useBurnupInitiatives } from '../../hooks/useBurnupInitiatives';
import WidgetSettingsField from './WidgetSettingsField';

// The initiative the widget shows: one of the project's open ones, or on a Home dashboard
// one its projects' issues are in. The picked one stays listed in both.
export default function InitiativeWidgetSettings({
  widget,
  project,
  onConfigChange,
}: WidgetSettingsProps) {
  const config = widget.config ?? {};
  const t = useTranslations('dashboards.initiative');
  const picked = config.initiativeId ?? null;
  const initiatives = useBurnupInitiatives(project, picked);
  return (
    <WidgetSettingsField label={t('label')}>
      <Select
        value={picked == null ? undefined : String(picked)}
        onValueChange={(v) => onConfigChange({ initiativeId: Number(v) })}
      >
        <SelectTrigger size="sm" className="w-[240px]" aria-label={t('label')}>
          <SelectValue placeholder={t('pickPlaceholder')} />
        </SelectTrigger>
        <SelectContent>
          {initiatives.map((i) => (
            <SelectItem key={i.id} value={String(i.id)}>
              <span dir="auto">{i.title}</span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </WidgetSettingsField>
  );
}
