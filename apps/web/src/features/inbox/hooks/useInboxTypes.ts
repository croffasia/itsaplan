import { useMemo } from 'react';
import { useNotificationKinds } from '@/cloud';
import type { AnyNotificationType } from '@/lib/api/endpoints/notifications';

// Comments are read in Discussions, so the Inbox has no 'commented'.
const CORE_TYPES: AnyNotificationType[] = [
  'assigned',
  'mentioned',
  'state_changed',
  'reacted',
  'join_request',
];

// The types of notification the Inbox lists: the core's, then those of the kinds an extension adds.
export function useInboxTypes(): AnyNotificationType[] {
  const kinds = useNotificationKinds();
  return useMemo(
    () => [...CORE_TYPES, ...kinds.flatMap((kind) => kind.types.map(({ type }) => type))],
    [kinds],
  );
}
