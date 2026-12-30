import { useTranslations } from 'next-intl';
import SettingsRow from '@/components/common/page/SettingsRow';
import AutosaveInput from '@/components/common/fields/AutosaveInput';
import OnOffStatus from '@/components/common/fields/OnOffStatus';
import { Switch } from '@/components/ui/switch';

// One state group's auto-archive threshold: the switch that turns archiving on for
// the group and the day count it waits, saved when its field loses focus. An editor still
// sees the day count while the group is off, disabled, so the stored value is readable. A
// reader gets "N days" when the group is on and Off when it is off (apps/web/AGENTS.md).
export default function SettingsAutoArchiveRow({
  title,
  description,
  on,
  days,
  editable,
  ready,
  onToggle,
  onDays,
}: {
  title: string;
  description: string;
  on: boolean;
  days: string;
  editable: boolean;
  ready: boolean;
  onToggle: (v: boolean) => void;
  onDays: (v: string) => Promise<void>;
}) {
  const t = useTranslations('settings.configuration');

  return (
    <SettingsRow
      title={title}
      description={description}
      control={
        editable ? (
          <div className="flex shrink-0 items-center gap-3">
            <AutosaveInput
              type="number"
              min={1}
              value={days}
              valid={(draft) => /^\d+$/.test(draft.trim()) && Number(draft) >= 1}
              onSave={onDays}
              disabled={!ready || !on}
              className="h-8 w-20"
            />
            <span className="text-xs text-muted-foreground">{t('days')}</span>
            <Switch checked={on} onCheckedChange={onToggle} disabled={!ready} />
          </div>
        ) : (
          <OnOffStatus on={on}>
            {on ? t('dayCount', { count: Number(days) }) : t('statusOff')}
          </OnOffStatus>
        )
      }
    />
  );
}
