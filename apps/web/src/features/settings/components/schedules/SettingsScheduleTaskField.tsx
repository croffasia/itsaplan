import { Textarea } from '@/components/ui/textarea';
import { SettingsScheduleField } from './SettingsScheduleField';
import { useTranslations } from 'next-intl';

const TASK_COPY = {
  cron: { placeholder: 'taskPlaceholder', hint: 'taskHint' },
  issue: { placeholder: 'issueTaskPlaceholder', hint: 'issueTaskHint' },
  email: { placeholder: 'emailTaskPlaceholder', hint: 'emailTaskHint' },
} as const;

// A run on an issue or an email already carries the event context, so the task of a
// schedule that is not a cron is optional.
export function SettingsScheduleTaskField({
  optional,
  kind = 'issue',
  value,
  onChange,
}: {
  optional: boolean;
  kind?: keyof typeof TASK_COPY;
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useTranslations('settings.schedules');
  const copy = optional ? TASK_COPY[kind] : TASK_COPY.cron;

  return (
    <SettingsScheduleField htmlFor="schedule-task" label={optional ? t('taskOptional') : t('task')}>
      <Textarea
        id="schedule-task"
        required={!optional}
        maxLength={20_000}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={t(copy.placeholder)}
        className="min-h-32 resize-y"
      />
      <p className="text-xs text-muted-foreground">{t(copy.hint)}</p>
    </SettingsScheduleField>
  );
}
