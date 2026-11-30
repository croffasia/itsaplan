'use client';

import PageHeader from '@/components/common/page/PageHeader';
import { SECTION_PREVIEW_CONTENT_CLASS } from '@/components/common/page/SectionPreview';
import SectionPreviewBanner from '@/components/common/page/SectionPreviewBanner';
import { useSettingsSectionText } from '@/hooks/useSectionLabels';
import { cn } from '@/lib/utils';
import SettingsFormsPreviewChannels from './SettingsFormsPreviewChannels';
import SettingsFormsPreviewQueue from './SettingsFormsPreviewQueue';

// One screen with no scroll: the channels set up here, and the project page their requests
// come to.
export default function SettingsFormsPreview() {
  const text = useSettingsSectionText()('forms');

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="mx-auto flex min-h-0 w-full max-w-[1600px] flex-1 flex-col px-4 pt-5 pb-6 sm:px-6 lg:px-8">
        <PageHeader
          title={text.label}
          description={text.description}
          actions={<SectionPreviewBanner feature="forms" />}
          className="mb-5"
        />
        <div
          className={cn(
            SECTION_PREVIEW_CONTENT_CLASS,
            'grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] gap-6 md:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]',
          )}
          aria-hidden
        >
          <SettingsFormsPreviewChannels />
          <SettingsFormsPreviewQueue />
        </div>
      </div>
    </div>
  );
}
