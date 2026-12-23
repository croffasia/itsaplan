'use client';

import { useRef, useState, type ReactElement } from 'react';
import { ChevronDown, LoaderCircle, Plus, Upload } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { useDocumentCreate } from '../../hooks/useDocumentCreate';
import type { WorkspaceDocumentsSpace } from '../../hooks/useDocumentsOfWorkspace';
import DocumentsWorkspaceSpaceAsk from './DocumentsWorkspaceSpaceAsk';

// A blank page or a Markdown file. With one space they go straight to it; with several each asks
// for the space first. The file input stays here: the picker is gone by the time a file is chosen.
export default function DocumentsWorkspaceHomeEmptyActions({
  creatable,
}: {
  creatable: WorkspaceDocumentsSpace[];
}) {
  const t = useTranslations('documents');
  const only = creatable.length === 1 ? creatable[0] : null;
  const [uploadTo, setUploadTo] = useState<WorkspaceDocumentsSpace | null>(null);
  const { create, upload, creating } = useDocumentCreate((only ?? uploadTo)?.key ?? '');
  const fileInput = useRef<HTMLInputElement>(null);
  const withSpaceAsk = (trigger: ReactElement, startUploading = false) =>
    only ? (
      trigger
    ) : (
      <DocumentsWorkspaceSpaceAsk
        creatable={creatable}
        startUploading={startUploading}
        onUpload={(space) => {
          setUploadTo(space);
          fileInput.current?.click();
        }}
      >
        {trigger}
      </DocumentsWorkspaceSpaceAsk>
    );

  return (
    <div className="flex flex-wrap justify-center gap-2">
      <input
        ref={fileInput}
        hidden
        type="file"
        accept=".md,.markdown,text/markdown"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.currentTarget.value = '';
          if (file && (only || uploadTo)) void upload(file);
        }}
      />
      {withSpaceAsk(
        <Button
          size="sm"
          className="shadow-none"
          disabled={creating}
          onClick={only ? () => void create({ parentId: null, isPrivate: false }) : undefined}
        >
          {creating ? <LoaderCircle className="animate-spin" /> : <Plus />}
          {t('newDocument')}
          {!only && <ChevronDown className="opacity-60" />}
        </Button>,
      )}
      {withSpaceAsk(
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground"
          disabled={creating}
          onClick={only ? () => fileInput.current?.click() : undefined}
        >
          <Upload />
          {t('uploadMarkdown')}
        </Button>,
        true,
      )}
    </div>
  );
}
