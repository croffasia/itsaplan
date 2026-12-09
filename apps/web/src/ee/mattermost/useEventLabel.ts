import { useTranslations } from 'next-intl';
import type { MattermostEvent } from './useMattermost';

// The names the webhook dialog gives the same events: "Issues · Created".
export function useEventLabel() {
  const t = useTranslations('settings.webhooks');
  return (event: MattermostEvent) => {
    const [group, action] = event.split('.') as [string, string];
    return `${t(`eventGroups.${group}` as never)} · ${t(`eventTypes.${group}.${action}.label` as never)}`;
  };
}
