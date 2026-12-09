'use client';

import { useRef } from 'react';
import type { Editor } from '@tiptap/react';
import { Paperclip } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useUploadDocumentAsset } from '../../services/documents.service';
import { uploadAndInsertFile } from '../DocumentMarkdownEditor';
import DocumentToolbarButton from './DocumentToolbarButton';

// Uploads a file of any type to the page and inserts it at the cursor.
export default function DocumentFileButton({
  editor,
  projectKey,
  documentId,
}: {
  editor: Editor;
  projectKey: string;
  documentId: number;
}) {
  const t = useTranslations('documents.toolbar');
  const input = useRef<HTMLInputElement>(null);
  const upload = useUploadDocumentAsset(projectKey, documentId);

  return (
    <>
      <DocumentToolbarButton label={t('file')} onClick={() => input.current?.click()}>
        <Paperclip />
      </DocumentToolbarButton>
      <input
        ref={input}
        className="sr-only"
        type="file"
        tabIndex={-1}
        aria-label={t('uploadFile')}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.currentTarget.value = '';
          if (file)
            void uploadAndInsertFile(
              editor,
              file,
              (chosen) => upload.mutateAsync(chosen),
              editor.state.selection.from,
            );
        }}
      />
    </>
  );
}
