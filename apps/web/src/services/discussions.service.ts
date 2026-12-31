import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  addCommentReaction,
  createComment,
  deleteComment,
  removeCommentReaction,
  updateComment,
} from '@/lib/api/endpoints/activity';
import type { Embeddable } from '@/components/common/editor/attachmentEmbed';
import { uploadAttachment, uploadInitiativeAttachment } from '@/lib/api/endpoints/attachments';
import {
  getDiscussion,
  getUnreadDiscussions,
  listDiscussionMessages,
  listDiscussions,
  markDiscussionRead,
  setDiscussionFollowing,
  type DiscussionMessage,
  type DiscussionRef,
} from '@/lib/api/endpoints/discussions';
import {
  addDocumentComment,
  addDocumentCommentReaction,
  deleteDocumentComment,
  removeDocumentCommentReaction,
  updateDocumentComment,
  uploadDocumentAsset,
} from '@/lib/api/endpoints/documents';
import {
  addInitiativeComment,
  addInitiativeCommentReaction,
  deleteInitiativeComment,
  removeInitiativeCommentReaction,
  updateInitiativeComment,
} from '@/lib/api/endpoints/initiatives';
import { qk } from '@/services/queryKeys';

export function useDiscussionsQuery(workspaceId: number | null, search: string) {
  return useInfiniteQuery({
    queryKey: qk.discussions(workspaceId ?? 0, search),
    queryFn: ({ pageParam }) => listDiscussions(workspaceId!, { cursor: pageParam, search }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled: workspaceId != null,
  });
}

export function useUnreadDiscussionsQuery(workspaceId: number | null) {
  return useQuery({
    queryKey: qk.discussionsUnread(workspaceId ?? 0),
    queryFn: () => getUnreadDiscussions(workspaceId!),
    enabled: workspaceId != null,
    select: (data) => data.unread,
  });
}

export function useDiscussionQuery(ref: DiscussionRef) {
  return useQuery({
    queryKey: qk.discussion(ref.kind, ref.id),
    queryFn: () => getDiscussion(ref),
  });
}

export function useDiscussionMessagesQuery(ref: DiscussionRef) {
  return useInfiniteQuery({
    queryKey: qk.discussionMessages(ref.kind, ref.id),
    queryFn: ({ pageParam }) => listDiscussionMessages(ref, pageParam),
    refetchOnMount: 'always',
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });
}

// A write refreshes the messages and the header of the discussion, and the list and its badge.
function useInvalidateDiscussion(ref: DiscussionRef) {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: qk.discussion(ref.kind, ref.id) });
    void qc.invalidateQueries({ queryKey: ['discussions'] });
  };
}

// Where a message's comment is written: an issue's (also in an initiative's discussion, where it
// carries its issue), an initiative's own, or a page's.
type CommentOwner =
  | { on: 'issue'; issueId: number; commentId: number | null }
  | { on: 'initiative'; initiativeId: number; commentId: number | null }
  | { on: 'document'; documentId: number; commentId: string | null };

function commentOwner(ref: DiscussionRef, message?: DiscussionMessage | null): CommentOwner {
  if (message?.issue)
    return { on: 'issue', issueId: message.issue.id, commentId: message.commentId };
  if (ref.kind === 'issue')
    return { on: 'issue', issueId: ref.id, commentId: message?.commentId ?? null };
  if (ref.kind === 'initiative')
    return { on: 'initiative', initiativeId: ref.id, commentId: message?.commentId ?? null };
  return { on: 'document', documentId: ref.id, commentId: message?.documentCommentId ?? null };
}

// A page's replies are one level deep: a reply goes to the thread's first comment.
function documentThreadOf(message: DiscussionMessage): string | undefined {
  if (message.replyTo) return message.replyTo.id.slice(1);
  return message.documentCommentId ?? undefined;
}

// Posts a message, or a reply to `replyTo`, as a comment of the object it belongs to.
export function useSendDiscussionMessage(ref: DiscussionRef) {
  const invalidate = useInvalidateDiscussion(ref);
  return useMutation({
    mutationFn: async ({
      body,
      internal,
      replyTo,
    }: {
      body: string;
      internal: boolean;
      replyTo: DiscussionMessage | null;
    }) => {
      const owner = commentOwner(ref, replyTo);
      if (owner.on === 'issue')
        await createComment(owner.issueId, {
          body,
          internal,
          replyToId: owner.commentId ?? undefined,
        });
      else if (owner.on === 'initiative')
        await addInitiativeComment(owner.initiativeId, {
          body,
          replyToId: owner.commentId ?? undefined,
        });
      else
        await addDocumentComment(owner.documentId, {
          body,
          parentId: replyTo ? documentThreadOf(replyTo) : undefined,
        });
    },
    onSuccess: invalidate,
  });
}

export function useEditDiscussionMessage(ref: DiscussionRef) {
  const invalidate = useInvalidateDiscussion(ref);
  return useMutation({
    mutationFn: async ({ message, body }: { message: DiscussionMessage; body: string }) => {
      const owner = commentOwner(ref, message);
      if (owner.commentId == null) return;
      if (owner.on === 'issue') await updateComment(owner.commentId, { body });
      else if (owner.on === 'initiative') await updateInitiativeComment(owner.commentId, body);
      else await updateDocumentComment(owner.documentId, owner.commentId, { body });
    },
    onSuccess: invalidate,
  });
}

// Resolves or reopens a page's thread on selected text from its first message.
export function useResolveDiscussionThread(ref: DiscussionRef) {
  const invalidate = useInvalidateDiscussion(ref);
  return useMutation({
    mutationFn: ({ message, resolved }: { message: DiscussionMessage; resolved: boolean }) =>
      updateDocumentComment(ref.id, message.documentCommentId!, { resolved }),
    onSuccess: invalidate,
  });
}

export function useDeleteDiscussionMessage(ref: DiscussionRef) {
  const qc = useQueryClient();
  const invalidate = useInvalidateDiscussion(ref);
  return useMutation({
    mutationFn: async (message: DiscussionMessage) => {
      const owner = commentOwner(ref, message);
      if (owner.commentId == null) return;
      if (owner.on === 'issue') await deleteComment(owner.commentId);
      else if (owner.on === 'initiative') await deleteInitiativeComment(owner.commentId);
      else await deleteDocumentComment(owner.documentId, owner.commentId);
    },
    onSuccess: (_data, message) => {
      invalidate();
      if (commentOwner(ref, message).on === 'issue') {
        void qc.invalidateQueries({ queryKey: qk.anyTrash });
      }
    },
  });
}

export function useToggleDiscussionReaction(ref: DiscussionRef) {
  const invalidate = useInvalidateDiscussion(ref);
  return useMutation({
    mutationFn: async ({
      message,
      emoji,
      add,
    }: {
      message: DiscussionMessage;
      emoji: string;
      add: boolean;
    }) => {
      const owner = commentOwner(ref, message);
      if (owner.commentId == null) return;
      if (owner.on === 'issue')
        await (add ? addCommentReaction : removeCommentReaction)(owner.commentId, emoji);
      else if (owner.on === 'initiative')
        await (add ? addInitiativeCommentReaction : removeInitiativeCommentReaction)(
          owner.commentId,
          emoji,
        );
      else
        await (add ? addDocumentCommentReaction : removeDocumentCommentReaction)(
          owner.documentId,
          owner.commentId,
          emoji,
        );
    },
    onSuccess: invalidate,
  });
}

// Stores a file of a message with the object the message is written to: an issue's files, an
// initiative's, or a page's. Only an issue's file can be `internal`.
export function useDiscussionUpload(ref: DiscussionRef) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      file,
      internal,
      to,
    }: {
      file: File;
      internal: boolean;
      to: DiscussionMessage | null;
    }): Promise<Embeddable> => {
      const owner = commentOwner(ref, to);
      if (owner.on === 'issue') return uploadAttachment(owner.issueId, file, internal);
      if (owner.on === 'initiative') return uploadInitiativeAttachment(owner.initiativeId, file);
      return uploadDocumentAsset(owner.documentId, file);
    },
    onSuccess: (_file, { to }) => {
      const owner = commentOwner(ref, to);
      if (owner.on === 'issue')
        void qc.invalidateQueries({ queryKey: qk.attachments(owner.issueId) });
      else if (owner.on === 'initiative')
        void qc.invalidateQueries({ queryKey: qk.initiativeAttachments(owner.initiativeId) });
    },
  });
}

// Reading a discussion reads its notifications: the list, its badge, the inbox, the Home
// counts of unread mentions and the app icon badge refresh.
function useInvalidateReads() {
  const qc = useQueryClient();
  return () => {
    for (const queryKey of [
      ['discussions'],
      ['notifications'],
      ['notificationsUnread'],
      ['homeCounts'],
      qk.notificationsUnreadTotal,
    ]) {
      void qc.invalidateQueries({ queryKey });
    }
  };
}

export function useMarkDiscussionRead(ref: DiscussionRef) {
  const invalidateReads = useInvalidateReads();
  return useMutation({
    mutationFn: (through: number) => markDiscussionRead(ref, through),
    meta: { suppressErrorToast: true },
    onSuccess: invalidateReads,
  });
}

// Leaving a discussion also reads it.
export function useSetDiscussionFollowing(ref: DiscussionRef) {
  const invalidate = useInvalidateDiscussion(ref);
  const invalidateReads = useInvalidateReads();
  return useMutation({
    mutationFn: (following: boolean) => setDiscussionFollowing(ref, following),
    onSuccess: (_data, following) => {
      invalidate();
      if (!following) invalidateReads();
    },
  });
}
