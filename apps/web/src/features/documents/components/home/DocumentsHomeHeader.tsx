'use client';

import { useRef, type ReactNode } from 'react';
import { LoaderCircle, Plus, Upload } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import DocumentSidebarButton from '../DocumentSidebarButton';
import DocumentsTeamLabel from '../DocumentsTeamLabel';

// The ways to write a page on a project's Docs home, for a viewer who may create pages.
export interface DocumentsHomeActions {
  creating: boolean;
  onCreate: () => void;
  onUpload: (file: File) => void;
}

// Without actions for a viewer who may not create pages.
export default function DocumentsHomeHeader({
  subtitle,
  team,
  actions,
}: {
  subtitle: ReactNode;
  team?: string;
  actions?: DocumentsHomeActions;
}) {
  const t = useTranslations('documents');
  const uploadInput = useRef<HTMLInputElement>(null);

  return (
    <header className="flex flex-wrap items-end gap-4">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <DocumentSidebarButton />
          <h1 className="text-[28px] leading-[1.15] font-semibold tracking-[-0.025em]">
            {t('title')}
          </h1>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {team && (
            <>
              <DocumentsTeamLabel name={team} />
              <span aria-hidden className="mx-1.5">
                ·
              </span>
            </>
          )}
          <span dir="auto">{subtitle}</span>
        </p>
      </div>
      {actions && (
        <div className="ms-auto flex gap-2">
          <input
            ref={uploadInput}
            className="sr-only"
            type="file"
            accept=".md,.markdown,text/markdown"
            aria-label={t('uploadMarkdown')}
            tabIndex={-1}
            disabled={actions.creating}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.currentTarget.value = '';
              if (file) actions.onUpload(file);
            }}
          />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-muted-foreground"
            disabled={actions.creating}
            onClick={() => uploadInput.current?.click()}
          >
            <Upload />
            <span className="max-md:sr-only">{t('uploadMarkdown')}</span>
          </Button>
          <Button
            type="button"
            size="sm"
            className="shadow-none"
            disabled={actions.creating}
            onClick={actions.onCreate}
          >
            {actions.creating ? <LoaderCircle className="animate-spin" /> : <Plus />}
            <span className="max-md:sr-only">{t('newDocument')}</span>
          </Button>
        </div>
      )}
    </header>
  );
}
