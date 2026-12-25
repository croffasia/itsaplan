import type { Editor } from '@tiptap/react';
import type { DocumentComment } from '@/lib/api/endpoints/documents';
import { useCommentApprovals } from '@/hooks/useCommentApprovals';
import { useDocumentSpace } from '../../context/documentSpace';
import { useSession } from '@/lib/auth-client';
import type { useDocumentComments } from '../../hooks/useDocumentComments';
import { highlightCommentMark } from '../../hooks/useDocumentCommentMarks';
import { jumpToComment } from '../../utils/documentComments';
import DocumentCommentThread from './DocumentCommentThread';

type DocumentCommentWrites = ReturnType<typeof useDocumentComments>;

// The threads of one tab of the comments panel. `comments` holds every comment of the
// page, so each thread finds its replies.
export default function DocumentCommentsThreads({
  editor,
  spaceKey,
  comments,
  threads,
  activeId,
  activeThreadId,
  canComment,
  reply,
  update,
  remove,
  react,
  onActiveChange,
  onReopen,
}: {
  editor: Editor | null;
  spaceKey: string;
  comments: DocumentComment[];
  threads: DocumentComment[];
  activeId: string | null;
  activeThreadId: string | null;
  canComment: boolean;
  reply: DocumentCommentWrites['reply'];
  update: DocumentCommentWrites['update'];
  remove: DocumentCommentWrites['remove'];
  react: DocumentCommentWrites['react'];
  onActiveChange: (id: string | null) => void;
  onReopen: (id: string) => void;
}) {
  const { data: session } = useSession();
  const space = useDocumentSpace();
  const images = new Map(space?.people.map((person) => [person.userId, person.image]));
  const documentId = comments[0]?.documentId;
  const { byComment } = useCommentApprovals(documentId == null ? null : { documentId });
  const busy = reply.isPending || update.isPending;

  return threads.map((comment) => (
    <DocumentCommentThread
      key={comment.id}
      spaceKey={spaceKey}
      comment={comment}
      replies={comments.filter((item) => item.parentId === comment.id)}
      images={images}
      approvals={byComment}
      userId={session?.user.id ?? null}
      manages={space?.access?.viewer.role === 'owner'}
      active={comment.id === activeThreadId}
      canComment={canComment}
      busy={busy}
      onActivate={() => {
        onActiveChange(comment.id);
        jumpToComment(editor, comment);
      }}
      onHover={(hovered) => highlightCommentMark(editor, hovered ? comment.id : activeId)}
      onResolve={() => {
        if (comment.id === activeId) onActiveChange(null);
        update.mutate({ id: comment.id, input: { resolved: true } });
      }}
      onReopen={() => {
        onReopen(comment.id);
        update.mutate({ id: comment.id, input: { resolved: false } });
      }}
      onReply={async (body) => {
        await reply.mutateAsync({ parentId: comment.id, body });
        onActiveChange(comment.id);
      }}
      onEdit={async (id, body) => {
        await update.mutateAsync({ id, input: { body } });
      }}
      onDelete={async (id) => {
        if (id === activeId) onActiveChange(null);
        await remove.mutateAsync(id);
      }}
      onReact={(id, emoji, add) => react.mutate({ id, emoji, add })}
    />
  ));
}
