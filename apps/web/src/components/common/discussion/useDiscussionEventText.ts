import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { DiscussionKind, DiscussionMessage } from '@/lib/api/endpoints/discussions';
import { useActivityText } from '@/hooks/useActivityText';
import { useInitiativeActivityText } from '@/hooks/useInitiativeActivityText';

const PAGE_EVENTS = ['edited', 'locked', 'unlocked', 'archived', 'restored', 'private', 'shared'];

// The words for an event in a discussion, after the actor's name: an issue's change reads as in
// its history, an initiative's as in its feed, a page's as one of its versions.
export function useDiscussionEventText(kind: DiscussionKind) {
  const t = useTranslations('discussions.events');
  const describeIssue = useActivityText();
  const describeInitiative = useInitiativeActivityText();

  return function describe(message: DiscussionMessage): ReactNode {
    const event = { action: message.action, payload: message.payload ?? {} };
    if (kind === 'document') {
      if (message.action === 'owner') return t('owner', { name: event.payload.to?.value ?? '' });
      if (message.action === 'edited' && message.edit?.blocks)
        return t('editedBlocks', { count: message.edit.blocks });
      return PAGE_EVENTS.includes(message.action ?? '') ? t(message.action as 'edited') : null;
    }
    if (kind === 'initiative' && message.issue == null) return describeInitiative(event);
    return describeIssue(event).line;
  };
}
