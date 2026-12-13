'use client';

import { useState, type ReactElement } from 'react';
import type { Project } from '@/lib/api/endpoints/projects';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import DocumentsWorkspaceNewPagePicker from './DocumentsWorkspaceNewPagePicker';

// The new page picker in a popover on `children`: it asks for the project before a page is made.
export default function DocumentsWorkspaceProjectAsk({
  creatable,
  title,
  startUploading,
  onUpload,
  children,
}: {
  creatable: Project[];
  title?: string;
  startUploading?: boolean;
  onUpload: (project: Project) => void;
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
          onUpload={(project) => {
            setOpen(false);
            onUpload(project);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
