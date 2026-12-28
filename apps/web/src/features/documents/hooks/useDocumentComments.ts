import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  addDocumentComment,
  addDocumentCommentReaction,
  deleteDocumentComment,
  removeDocumentCommentReaction,
  updateDocumentComment,
} from '@/lib/api/endpoints/documents';
import { qk } from '@/services/queryKeys';
import type { DocumentSelection } from '../components/DocumentSelectionActions';
import { useDocumentCommentsQuery } from '../services/documents.service';

// The comments of a page and the writes on them. Starting a thread renders its own
// error, since the usual cause is text that changed under the selection.
export function useDocumentComments(spaceKey: string, documentId: number, version: number) {
  const qc = useQueryClient();
  const key = qk.documentComments(spaceKey, documentId);
  const refresh = () => qc.invalidateQueries({ queryKey: key });
  const query = useDocumentCommentsQuery(spaceKey, documentId);
  const start = useMutation({
    meta: { suppressErrorToast: true },
    mutationFn: (input: DocumentSelection & { body: string }) =>
      addDocumentComment(documentId, {
        ...input,
        quote: input.quote.slice(0, 2000),
        version: input.version ?? version,
      }),
    onSuccess: refresh,
  });
  const commentOnPage = useMutation({
    mutationFn: (body: string) => addDocumentComment(documentId, { body, version }),
    onSuccess: refresh,
  });
  const reply = useMutation({
    mutationFn: (input: { parentId: string; body: string }) =>
      addDocumentComment(documentId, { ...input, version }),
    onSuccess: refresh,
  });
  const update = useMutation({
    mutationFn: ({ id, input }: { id: string; input: { body?: string; resolved?: boolean } }) =>
      updateDocumentComment(documentId, id, input),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (id: string) => deleteDocumentComment(documentId, id),
    onSuccess: refresh,
  });
  const react = useMutation({
    mutationFn: async ({ id, emoji, add }: { id: string; emoji: string; add: boolean }) => {
      await (add ? addDocumentCommentReaction : removeDocumentCommentReaction)(
        documentId,
        id,
        emoji,
      );
    },
    onSuccess: refresh,
  });
  return { query, start, commentOnPage, reply, update, remove, react };
}
