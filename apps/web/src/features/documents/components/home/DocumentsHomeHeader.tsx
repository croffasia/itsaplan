'use client';

import { useRef, type ReactNode } from 'react';
import { LoaderCircle, Plus, Upload } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import PageHeader from '@/components/common/page/PageHeader';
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
  team?: { name: string; image: string | null };
  actions?: DocumentsHomeActions;
}) {
  const t = useTranslations('documents');
  const uploadInput = useRef<HTMLInputElement>(null);

  return (
    <PageHeader
      className="mb-0"
      icon={<DocumentSidebarButton />}
      title={t('title')}
      description={
        <>
          {team && (
            <>
              <DocumentsTeamLabel name={team.name} image={team.image} />
              <span aria-hidden className="mx-1.5">
                ·
              </span>
            </>
          )}
          <span dir="auto">{subtitle}</span>
        </>
      }
      actions={
        actions && (
          <>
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
              {t('uploadMarkdown')}
            </Button>
            <Button
              type="button"
              size="sm"
              className="shadow-none"
              disabled={actions.creating}
              onClick={actions.onCreate}
            >
              {actions.creating ? <LoaderCircle className="animate-spin" /> : <Plus />}
              {t('newDocument')}
            </Button>
          </>
        )
      }
    />
  );
}
