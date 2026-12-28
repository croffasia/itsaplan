import { useTranslations } from 'next-intl';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import WidgetSettingsField from './WidgetSettingsField';

export const LIMIT_OPTIONS = [5, 10, 20, 50];

// Row-count picker shared by the settings of the list widgets and the breakdown.
export default function LimitSelect({
  value,
  onChange,
}: {
  value: number;
  onChange: (limit: number) => void;
}) {
  const t = useTranslations('dashboards');
  return (
    <WidgetSettingsField label={t('rows')}>
      <Select value={String(value)} onValueChange={(v) => onChange(Number(v))}>
        <SelectTrigger size="sm" className="w-[110px]" aria-label={t('rows')}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {LIMIT_OPTIONS.map((n) => (
            <SelectItem key={n} value={String(n)}>
              {t('showRows', { count: n })}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </WidgetSettingsField>
  );
}
