import { MatrixCheckbox } from '@/components/common/permissions/MatrixCheckbox';
import { useWebhookEventText } from '../../hooks/useWebhookEventText';
import type { WebhookEventGroup } from '../../utils/webhookEventGroups';
import { SettingsWebhookEventExample } from './SettingsWebhookEventExample';

export function SettingsWebhookEventGroup({
  group,
  order,
  selected,
  onToggle,
}: {
  group: WebhookEventGroup;
  order: number;
  selected: Set<string>;
  onToggle: (events: string[], on: boolean) => void;
}) {
  const text = useWebhookEventText();
  const names = group.events.map((one) => one.event);
  const count = names.filter((event) => selected.has(event)).length;
  const all = count === names.length;

  return (
    <section className="rounded-lg bg-muted/40 pb-1" style={{ order }}>
      <label className="flex min-h-11 cursor-pointer items-center gap-2.5 border-b border-border/60 px-3 text-sm font-medium sm:min-h-10">
        <MatrixCheckbox
          checked={all || (count > 0 && 'indeterminate')}
          onCheckedChange={() => onToggle(names, !all)}
        />
        {text.group(group.key)}
      </label>
      <div className="pt-1">
        {group.events.map(({ event, example }) => (
          <div
            key={event}
            className="group/event flex min-h-11 items-center gap-1 ps-3 pe-1 hover:bg-muted/60 sm:min-h-9"
          >
            <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-sm">
              <MatrixCheckbox
                checked={selected.has(event)}
                onCheckedChange={(value) => onToggle([event], value === true)}
              />
              <span className="truncate">{text.label(event)}</span>
            </label>
            {example != null && <SettingsWebhookEventExample event={event} example={example} />}
          </div>
        ))}
      </div>
    </section>
  );
}
