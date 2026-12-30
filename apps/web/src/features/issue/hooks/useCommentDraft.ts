import { useEffect, useRef, useState } from 'react';
import {
  readCommentDraft,
  writeCommentDraft,
  type CommentDraft,
  type CommentDraftBox,
} from '@/utils/commentDrafts';

// The text of a comment box and who will see it, saved as a draft on every change. A box left
// empty, or holding the unchanged text of the comment being edited, keeps no draft.
export function useCommentDraft(
  userId: string | null,
  issueId: number,
  box: CommentDraftBox,
  initialBody = '',
) {
  const [draft, setDraft] = useState<CommentDraft>({ body: initialBody, internal: false });
  // Counts the reads of the stored text. An editor reads its content once, at mount,
  // so it remounts on each; 0 until the first read.
  const [loaded, setLoaded] = useState(0);
  // Read through a ref: a comment changed elsewhere must not replace the text being typed.
  const initialBodyRef = useRef(initialBody);
  initialBodyRef.current = initialBody;
  // The latest draft, so a change of one half in the same tick as the other loses neither.
  const latest = useRef(draft);

  const show = (next: CommentDraft) => {
    latest.current = next;
    setDraft(next);
  };

  // Read in an effect so the stored text does not differ from the server markup.
  useEffect(() => {
    if (userId) {
      const stored = readCommentDraft(userId, issueId, box);
      show(stored ?? { body: initialBodyRef.current, internal: false });
    }
    setLoaded((n) => n + 1);
  }, [userId, issueId, box]);

  const change = (part: Partial<CommentDraft>) => {
    const next = { ...latest.current, ...part };
    show(next);
    if (!userId) return;
    const unsent = next.body.trim() !== '' && next.body !== initialBody;
    writeCommentDraft(userId, issueId, box, unsent ? next : null);
  };

  const discard = () => {
    // Another tab can write to the same box while a comment is being sent.
    if (userId && readCommentDraft(userId, issueId, box)?.body === draft.body)
      writeCommentDraft(userId, issueId, box, null);
  };

  return {
    ...draft,
    setBody: (body: string) => change({ body }),
    setInternal: (internal: boolean) => change({ internal }),
    clear: () => show({ body: '', internal: false }),
    discard,
    loaded,
  };
}
