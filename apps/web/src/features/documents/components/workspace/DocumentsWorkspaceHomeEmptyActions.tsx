'use client';

import { Fragment, useRef, useState, type ReactElement } from 'react';
import { ChevronDown, LoaderCircle, Plus, Upload } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { useDocumentCreate } from '../../hooks/useDocumentCreate';
import type { WorkspaceDocumentsSpace } from '../../hooks/useDocumentsOfWorkspace';
import { DOCUMENT_STARTERS } from '../../utils/documentHome';
import DocumentsWorkspaceSpaceAsk from './DocumentsWorkspaceSpaceAsk';

// A blank page, a Markdown file or a common page to start from. With one space they go straight
// to it; with several each asks for the space first. The file input stays here: the picker is
// gone by the time a file is chosen.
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
  const withSpaceAsk = (
    trigger: ReactElement,
    options: { title?: string; startUploading?: boolean } = {},
  ) =>
    only ? (
      trigger
    ) : (
      <DocumentsWorkspaceSpaceAsk
        creatable={creatable}
        {...options}
        onUpload={(space) => {
          setUploadTo(space);
          fileInput.current?.click();
        }}
      >
        {trigger}
      </DocumentsWorkspaceSpaceAsk>
    );

  return (
    <div className="flex flex-col items-center gap-10">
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
          { startUploading: true },
        )}
      </div>
      <div className="flex max-w-xl flex-col items-center gap-2.5">
        <p className="text-[13px] text-muted-foreground">{t('home.startersTitle')}</p>
        <div className="flex flex-wrap justify-center gap-1.5">
          {DOCUMENT_STARTERS.map((key) => {
            const title = t(`home.starters.${key}`);
            return (
              <Fragment key={key}>
                {withSpaceAsk(
                  <button
                    type="button"
                    disabled={creating}
                    onClick={only ? () => void create({ parentId: null, title }) : undefined}
                    className="h-7 rounded-full bg-muted/70 px-2.5 text-[13px] text-muted-foreground transition-colors outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
                  >
                    {title}
                  </button>,
                  { title },
                )}
              </Fragment>
            );
          })}
        </div>
      </div>
    </div>
  );
}
