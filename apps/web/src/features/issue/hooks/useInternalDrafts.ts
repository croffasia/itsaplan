import { useState } from 'react';

// Keep private drafts in this issue panel only, including while the section is collapsed.
export function useInternalDrafts() {
  const [drafts, setDrafts] = useState(new Map<number | undefined, { body: string }>());
  return (commentId?: number) => {
    const draft = drafts.get(commentId);
    return {
      body: draft?.body,
      change: (body: string) => setDrafts((current) => new Map(current).set(commentId, { body })),
      clear: () =>
        setDrafts((current) => {
          // A late save can finish after the next draft has started.
          if (current.get(commentId) !== draft) return current;
          const next = new Map(current);
          next.delete(commentId);
          return next;
        }),
    };
  };
}

export type InternalDrafts = ReturnType<typeof useInternalDrafts>;
export type InternalDraft = ReturnType<InternalDrafts>;
