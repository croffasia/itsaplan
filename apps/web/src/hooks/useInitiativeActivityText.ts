import { useTranslations } from 'next-intl';
import type { ActivityPayload } from '@/lib/api/endpoints/activity';
import { formatDate } from '@/utils/dates';
import { STATUS_META } from '@/utils/initiativeMeta';
import { usePriorityLabel } from './usePriorityLabel';

const fmtDate = (v: string | null) => (v ? formatDate(v) : '');

// The words for a change of an initiative itself, after the actor's name.
export function useInitiativeActivityText() {
  const t = useTranslations('initiatives.feed');
  const tStatus = useTranslations('initiatives.status');
  const priorityLabel = usePriorityLabel();

  return function describeInitiative(a: { action: string | null; payload: ActivityPayload }) {
    const from = a.payload.from?.value ?? null;
    const to = a.payload.to?.value ?? null;
    switch (a.action) {
      case 'created':
        return t('createdInitiative');
      case 'title':
        return t('renamed', { title: to ?? '' });
      case 'description':
        return to ? t('descriptionUpdated') : t('descriptionCleared');
      case 'status':
        return t('statusSet', {
          status: to && to in STATUS_META ? tStatus(to as keyof typeof STATUS_META) : (to ?? ''),
        });
      case 'priority':
        return to ? t('prioritySet', { priority: priorityLabel(to) }) : t('priorityRemoved');
      case 'owner':
        return to ? t('ownerSet', { name: to }) : t('ownerRemoved', { name: from ?? '' });
      case 'start_date':
        return to ? t('startDateSet', { date: fmtDate(to) }) : t('startDateRemoved');
      case 'target_date':
        return to ? t('targetDateSet', { date: fmtDate(to) }) : t('targetDateRemoved');
      case 'team':
        return to ? t('teamSet', { team: to }) : t('teamRemoved');
      case 'label_add':
        return t('labelAdded', { label: to ?? '' });
      case 'label_remove':
        return t('labelRemoved', { label: from ?? '' });
      default:
        return a.action ?? '';
    }
  };
}
