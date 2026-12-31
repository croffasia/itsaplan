import { useEffect, useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import type { Discussion, DiscussionMessage } from '@/lib/api/endpoints/discussions';
import { useSession } from '@/lib/auth-client';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { qk } from '@/services/queryKeys';
import { useStorageSettingsQuery } from '@/services/storage.service';
import {
  useDeleteDiscussionMessage,
  useDiscussionUpload,
  useDiscussionMessagesQuery,
  useEditDiscussionMessage,
  useMarkDiscussionRead,
  useResolveDiscussionThread,
  useSendDiscussionMessage,
  useToggleDiscussionReaction,
} from '@/services/discussions.service';
import { attachmentError } from '@/utils/uploadLimits';
import { discussionScope } from './discussionScope';

// The messages of a discussion, oldest first, and the writes on them. Showing them reads the
// discussion, and so does a message that arrives while they show.
export function useDiscussionThread(discussion: Discussion, workspaceId: number) {
  const ref = useMemo(
    () => ({ kind: discussion.kind, id: discussion.id }),
    [discussion.kind, discussion.id],
  );
  const viewerId = useSession().data?.user.id ?? null;
  const query = useDiscussionMessagesQuery(ref);
  const send = useSendDiscussionMessage(ref);
  const edit = useEditDiscussionMessage(ref);
  const remove = useDeleteDiscussionMessage(ref);
  const react = useToggleDiscussionReaction(ref);
  const resolve = useResolveDiscussionThread(ref);
  const upload = useDiscussionUpload(ref);
  const limits = useStorageSettingsQuery().data;
  const tUpload = useTranslations('common.uploadLimits');
  const { mutate: markRead } = useMarkDiscussionRead(ref);

  useLiveRefresh({
    scope: discussionScope(discussion, workspaceId),
    targets: [qk.discussionMessages(ref.kind, ref.id), qk.discussion(ref.kind, ref.id)],
  });

  const messages = useMemo(
    () => (query.data?.pages.flatMap((page) => page.items) ?? []).reverse(),
    [query.data],
  );
  const through = messages.length ? query.data?.pages[0]?.readThrough : null;
  useEffect(() => {
    if (through == null) return;
    if (!document.hidden) {
      markRead(through);
      return;
    }
    const onVisible = () => markRead(through);
    document.addEventListener('visibilitychange', onVisible, { once: true });
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [through, ref, markRead]);

  // A file goes with the message it is in: `to` is the message it answers or edits. The api
  // enforces the same limits; checking here avoids sending a file it would refuse.
  const uploadTo = (to: DiscussionMessage | null) =>
    discussion.canAttach
      ? (file: File) => {
          const reason = attachmentError(file, limits, tUpload);
          if (reason) {
            toast.error(reason);
            return Promise.reject(new Error(reason));
          }
          // Internal until the message is sent: one for everyone opens the files it embeds.
          const internal = discussion.canCommentInternally || !!to?.internal;
          return upload.mutateAsync({ file, internal, to });
        }
      : undefined;

  return { query, messages, viewerId, send, edit, remove, react, resolve, uploadTo };
}
