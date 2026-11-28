import { useWebhookEventTypesQuery } from '@/services/webhooks.service';
import { webhookEventColumns, webhookEventGroups } from '../../utils/webhookEventGroups';
import { SettingsWebhookEventGroup } from './SettingsWebhookEventGroup';

// `kept` are the events the webhook has, so one the instance no longer offers stays listed.
export function SettingsWebhookEvents({
  projectKey,
  kept,
  selected,
  onChange,
  labelledBy,
}: {
  projectKey: string;
  kept: string[];
  selected: Set<string>;
  onChange: (next: Set<string>) => void;
  labelledBy: string;
}) {
  const offered = useWebhookEventTypesQuery(projectKey);
  // Until the list arrives, `kept` alone would show in cards picked by name and then move.
  if (offered.isPending) return null;
  const groups = webhookEventGroups(offered.data ?? [], kept);
  const columns = webhookEventColumns(groups);

  function toggle(events: string[], on: boolean) {
    const next = new Set(selected);
    for (const event of events) {
      if (on) next.add(event);
      else next.delete(event);
    }
    onChange(next);
  }

  // Below sm the columns dissolve into one list, and `order` keeps the cards in the api's order.
  return (
    <div
      role="group"
      aria-labelledby={labelledBy}
      className="flex flex-col gap-3 sm:grid sm:grid-cols-2 sm:items-start"
    >
      {columns.map((column, index) => (
        <div key={index} className="contents sm:flex sm:flex-col sm:gap-3">
          {column.map((group) => (
            <SettingsWebhookEventGroup
              key={group.key}
              group={group}
              order={groups.indexOf(group)}
              selected={selected}
              onToggle={toggle}
            />
          ))}
        </div>
      ))}
    </div>
  );
}
