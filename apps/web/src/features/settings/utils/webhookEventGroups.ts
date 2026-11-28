import type { WebhookEvent } from '@/lib/api/endpoints/webhooks';

export interface WebhookEventGroup {
  key: string;
  // example is null for an event the instance no longer offers.
  events: { event: string; example: unknown }[];
}

// The cards of the webhook dialog, one per group in the order the api lists them. An event the
// instance no longer offers stays while the webhook has it, in the group its name starts with.
export function webhookEventGroups(offered: WebhookEvent[], kept: string[]): WebhookEventGroup[] {
  const groups: WebhookEventGroup[] = [];
  const add = (key: string, event: string, example: unknown) => {
    let group = groups.find((one) => one.key === key);
    if (!group) {
      group = { key, events: [] };
      groups.push(group);
    }
    group.events.push({ event, example });
  };
  for (const one of offered) add(one.group, one.event, one.example);
  for (const event of kept) {
    if (!offered.some((one) => one.event === event)) add(event.split('.')[0], event, null);
  }
  return groups;
}

// Two columns of about the same height: each card goes to the shorter one, its title counted
// as a row.
export function webhookEventColumns(groups: WebhookEventGroup[]): WebhookEventGroup[][] {
  const columns: WebhookEventGroup[][] = [[], []];
  const rows = [0, 0];
  for (const group of groups) {
    const at = rows[0] <= rows[1] ? 0 : 1;
    columns[at].push(group);
    rows[at] += group.events.length + 1;
  }
  return columns;
}
