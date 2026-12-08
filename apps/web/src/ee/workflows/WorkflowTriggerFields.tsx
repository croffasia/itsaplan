'use client';

import { useTranslations } from 'next-intl';
import CopyButton from '@/components/common/CopyButton';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { API_URL } from '@/lib/api/core/client';
import { ISSUE_EVENTS, type IssueEvent, type TriggerData, type TriggerType } from './useWorkflows';

// next-intl reads a '.' in a key as nesting, so the messages name 'issue.created' as
// 'issue_created'.
type EventKey<E extends string> = E extends `${infer A}.${infer B}` ? `${A}_${B}` : E;
const eventKey = (event: IssueEvent) => event.replace('.', '_') as EventKey<IssueEvent>;

const TYPES: TriggerType[] = ['manual', 'schedule', 'issue_event', 'webhook'];

export default function WorkflowTriggerFields({
  data,
  onChange,
}: {
  data: TriggerData;
  onChange: (patch: Partial<TriggerData>) => void;
}) {
  const t = useTranslations('zuna.workflows');
  const events = data.events ?? [];
  // A name still at its type's default follows the type.
  const changeType = (trigger: TriggerType) =>
    onChange(
      data.name === t(`triggerType.${data.trigger}`)
        ? { trigger, name: t(`triggerType.${trigger}`) }
        : { trigger },
    );
  const toggle = (event: IssueEvent, on: boolean) =>
    onChange({ events: on ? [...events, event] : events.filter((one) => one !== event) });

  return (
    <>
      <div className="space-y-1.5">
        <Label>{t('inspector.type')}</Label>
        <Select value={data.trigger} onValueChange={(v) => changeType(v as TriggerType)}>
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TYPES.map((type) => (
              <SelectItem key={type} value={type}>
                {t(`triggerType.${type}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {data.trigger === 'schedule' && (
        <div className="space-y-1.5">
          <Label htmlFor="wf-cron">{t('inspector.cron')}</Label>
          <Input
            id="wf-cron"
            dir="ltr"
            className="font-mono"
            placeholder="0 9 * * 1-5"
            value={data.cron ?? ''}
            onChange={(e) => onChange({ cron: e.target.value })}
          />
        </div>
      )}
      {data.trigger === 'issue_event' && (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{t('inspector.events')}</legend>
          {ISSUE_EVENTS.map((event) => (
            <label key={event} className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={events.includes(event)}
                onCheckedChange={(on) => toggle(event, on === true)}
              />
              {t(`event.${eventKey(event)}`)}
            </label>
          ))}
        </fieldset>
      )}
      {data.trigger === 'webhook' && (
        <div className="space-y-1.5">
          <Label>{t('inspector.webhookUrl')}</Label>
          {data.webhookToken ? (
            <>
              <div dir="ltr" className="flex items-center gap-1 rounded-md bg-muted px-2 py-1.5">
                <code className="min-w-0 flex-1 truncate text-xs">
                  {`${API_URL}/workflow-hooks/${data.webhookToken}`}
                </code>
                <CopyButton text={`${API_URL}/workflow-hooks/${data.webhookToken}`} />
              </div>
              <p className="text-xs text-muted-foreground">{t('inspector.webhookHelp')}</p>
            </>
          ) : (
            <p className="text-xs text-muted-foreground">{t('inspector.webhookSave')}</p>
          )}
        </div>
      )}
    </>
  );
}
