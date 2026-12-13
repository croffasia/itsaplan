'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import DocumentCommentReply from './DocumentCommentReply';

// The box at the foot of the comments panel that starts a thread on the whole page.
export default function DocumentCommentsPageBox({
  projectKey,
  documentId,
  busy,
  onSend,
}: {
  projectKey: string;
  documentId: number;
  busy: boolean;
  onSend: (body: string) => Promise<void>;
}) {
  const t = useTranslations('documents.comments');
  const [body, setBody] = useState('');
  return (
    <DocumentCommentReply
      projectKey={projectKey}
      documentId={documentId}
      value={body}
      placeholder={t('pagePlaceholder')}
      busy={busy}
      className="shrink-0 border-t border-border/60 p-3"
      onValueChange={setBody}
      onReply={onSend}
    />
  );
}
