'use client';

import type { ReactNode } from 'react';
import type { ProFeature } from '@/utils/app';
import { SectionPreviewBanner } from '@/cloud';
import { cn } from '@/lib/utils';
import PageHeader from './PageHeader';
import { SECTION_PREVIEW_CONTENT_CLASS } from './SectionPreview';

// The preview of a page that fills the screen, such as a queue or a canvas: the title and where
// it is available at the page's padding, over the page drawn edge to edge down to the bottom.
export default function SectionPreviewPage({
  feature,
  title,
  description,
  docs,
  children,
}: {
  feature: ProFeature;
  title: string;
  description: ReactNode;
  docs?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <PageHeader
        title={title}
        description={description}
        docs={docs}
        actions={<SectionPreviewBanner feature={feature} />}
        className="mb-0 shrink-0 px-4 py-4 sm:px-6 lg:px-7"
      />
      <div
        className={cn(SECTION_PREVIEW_CONTENT_CLASS, 'flex min-h-0 flex-1 flex-col border-t')}
        aria-hidden
      >
        {children}
      </div>
    </div>
  );
}
