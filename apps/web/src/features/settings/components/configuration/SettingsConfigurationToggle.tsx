import { useTranslations } from 'next-intl';
import OnOffStatus from '@/components/common/fields/OnOffStatus';
import { Switch } from '@/components/ui/switch';

// A reader gets the state, not a disabled switch (apps/web/AGENTS.md). `disabled` is for
// someone who may change it while the stored value loads.
export default function SettingsConfigurationToggle({
  checked,
  editable,
  disabled = false,
  onCheckedChange,
}: {
  checked: boolean;
  editable: boolean;
  disabled?: boolean;
  onCheckedChange: (v: boolean) => void;
}) {
  const t = useTranslations('settings.configuration');

  return editable ? (
    <Switch checked={checked} disabled={disabled} onCheckedChange={onCheckedChange} />
  ) : (
    <OnOffStatus on={checked}>{t(checked ? 'statusOn' : 'statusOff')}</OnOffStatus>
  );
}
