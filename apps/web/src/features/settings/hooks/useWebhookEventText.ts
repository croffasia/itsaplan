import { useTranslations } from 'next-intl';

// The words of a webhook event and its group. The hosted build names the ones it adds in its
// messages; one without a name is named from its key ('agent_workflow_run' → 'Agent workflow
// run', 'issue.sla_missed' → 'Sla missed').
export function useWebhookEventText() {
  const t = useTranslations('settings.webhooks');
  const text = (key: string, fallback: string) => {
    const path = key as Parameters<typeof t.has>[0];
    return t.has(path) ? t(path) : fallback;
  };
  return {
    group: (group: string) => text(`eventGroups.${group}`, words(group)),
    label: (event: string) =>
      text(`eventTypes.${event}.label`, words(event.slice(event.indexOf('.') + 1))),
    hint: (event: string) => text(`eventTypes.${event}.hint`, ''),
  };
}

function words(key: string): string {
  const spaced = key.replace(/_/g, ' ');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}
