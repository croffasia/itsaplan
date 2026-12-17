'use client';

import { useRef, useState } from 'react';
import { LocateFixed, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useDocumentCreate } from '../../hooks/useDocumentCreate';
import type { WorkspaceDocumentsSpace } from '../../hooks/useDocumentsOfWorkspace';
import DocumentIconButton from '../DocumentIconButton';
import DocumentsWorkspaceNewPagePicker from './DocumentsWorkspaceNewPagePicker';

// The rail's title, the way to the open page in the list, and a new page, blank or from a
// Markdown file, in one of the spaces the user may add pages to. The file input stays here:
// the picker is gone by the time a file is chosen.
export default function DocumentsWorkspaceRailHeader({
  creatable,
  recent,
  onLocate,
}: {
  creatable: WorkspaceDocumentsSpace[];
  recent: string[];
  onLocate?: () => void;
}) {
  const t = useTranslations('documents');
  const [open, setOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploadTo, setUploadTo] = useState<WorkspaceDocumentsSpace | null>(null);
  const { upload } = useDocumentCreate(uploadTo?.key ?? '');

  return (
    <div className="flex h-12 shrink-0 items-center gap-1.5 ps-4 pe-3">
      <h2 className="text-sm font-semibold tracking-[-0.01em]">{t('title')}</h2>
      <div className="ms-auto flex gap-0.5">
        {onLocate && (
          <DocumentIconButton label={t('workspace.locate')} onClick={onLocate}>
            <LocateFixed />
          </DocumentIconButton>
        )}
        {creatable.length > 0 && (
          <>
            <input
              ref={fileInput}
              hidden
              type="file"
              accept=".md,.markdown,text/markdown"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.currentTarget.value = '';
                if (file && uploadTo) void upload(file);
              }}
            />
            <Popover open={open} onOpenChange={setOpen}>
              <PopoverTrigger asChild>
                <DocumentIconButton label={t('newDocument')}>
                  <Plus />
                </DocumentIconButton>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-72 p-0">
                <DocumentsWorkspaceNewPagePicker
                  creatable={creatable}
                  recent={recent}
                  onPicked={() => setOpen(false)}
                  onUpload={(space) => {
                    setUploadTo(space);
                    setOpen(false);
                    fileInput.current?.click();
                  }}
                />
              </PopoverContent>
            </Popover>
          </>
        )}
      </div>
    </div>
  );
}
