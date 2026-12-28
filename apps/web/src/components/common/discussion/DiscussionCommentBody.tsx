'use client';

import MarkdownEditor from '@/components/common/editor/MarkdownEditor';

// The text of a message, read-only.
export default function DiscussionCommentBody({ body }: { body: string | null }) {
  return (
    <MarkdownEditor
      // The editor reads its content once, at mount: an edit has to remount it.
      key={body}
      className="comment-body text-sm text-foreground/90"
      defaultValue={body ?? ''}
      editable={false}
    />
  );
}
