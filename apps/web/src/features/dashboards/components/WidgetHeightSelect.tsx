import { useTranslations } from 'next-intl';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import WidgetSettingsField from './widgets/WidgetSettingsField';

// Whether a widget's height follows its content or stays as it was dragged to.
export default function WidgetHeightSelect({
  autoHeight,
  onChange,
}: {
  autoHeight: boolean;
  onChange: (autoHeight: boolean) => void;
}) {
  const t = useTranslations('dashboards.height');
  return (
    <WidgetSettingsField label={t('label')}>
      <Select value={autoHeight ? 'fit' : 'fixed'} onValueChange={(v) => onChange(v === 'fit')}>
        <SelectTrigger size="sm" className="w-[150px]" aria-label={t('label')}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="fit">{t('fit')}</SelectItem>
          <SelectItem value="fixed">{t('fixed')}</SelectItem>
        </SelectContent>
      </Select>
    </WidgetSettingsField>
  );
}
