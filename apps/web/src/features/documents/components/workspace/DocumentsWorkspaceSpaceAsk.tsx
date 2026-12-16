'use client';

import { useState, type ReactElement } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { WorkspaceDocumentsSpace } from '../../hooks/useDocumentsOfWorkspace';
import DocumentsWorkspaceNewPagePicker from './DocumentsWorkspaceNewPagePicker';

// The new page picker in a popover on `children`: it asks for the space before a page is made.
export default function DocumentsWorkspaceSpaceAsk({
  creatable,
  title,
  startUploading,
  onUpload,
  children,
}: {
  creatable: WorkspaceDocumentsSpace[];
  title?: string;
  startUploading?: boolean;
  onUpload: (space: WorkspaceDocumentsSpace) => void;
  children: ReactElement;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent className="w-72 p-0">
        <DocumentsWorkspaceNewPagePicker
          creatable={creatable}
          recent={[]}
          title={title}
          startUploading={startUploading}
          onPicked={() => setOpen(false)}
          onUpload={(space) => {
            setOpen(false);
            onUpload(space);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
