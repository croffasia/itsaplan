'use client';

import { useTranslations } from 'next-intl';
import type { Initiative } from '@/lib/api/endpoints/initiatives';
import MarkdownEditor from '@/components/common/editor/MarkdownEditor';
import { HtmlPreview } from '@/components/common/attachments/HtmlPreview';
import { isHtmlAttachment } from '@/utils/uploadLimits';
import { useInitiativeAttachmentsQuery } from '../../services/attachments.service';
import InitiativeSide from './InitiativeSide';

// The initiative's own text: its title and its description as markdown, with its discussion,
// watchers, linked Docs and files beside them. The numbers and the activity feed are the
// Progress tab. In the project `projectKey` the Docs are that project's pages; under Home they
// are the pages of every project.
export default function InitiativeOverview({
  initiative,
  projectKey,
}: {
  initiative: Initiative;
  projectKey: string | null;
}) {
  const t = useTranslations('initiatives');
  const hasDescription = initiative.description.trim().length > 0;
  const previews =
    useInitiativeAttachmentsQuery(initiative.id).data?.filter(isHtmlAttachment) ?? [];

  return (
    // A container query, not a viewport one: the sidebar takes width off this
    // column, so the viewport says nothing about whether the two fit side by side.
    <div className="@container flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="flex flex-col gap-8 p-4 sm:p-6 lg:p-7 @4xl:min-h-0 @4xl:flex-1 @4xl:flex-row @4xl:gap-0 @4xl:p-0">
        <div className="min-w-0 flex-1 @4xl:overflow-y-auto @4xl:p-7">
          <div className="max-w-3xl">
            <h1 className="text-2xl font-semibold tracking-tight">{initiative.title}</h1>
            {hasDescription && (
              <MarkdownEditor
                className="mt-4 text-sm"
                // The editor reads its content once, at mount: a save has to remount it.
                key={initiative.updatedAt}
                defaultValue={initiative.description}
                editable={false}
              />
            )}
            {!hasDescription && previews.length === 0 && (
              <p className="mt-4 text-sm text-subtle-foreground italic">{t('noDescription')}</p>
            )}
          </div>
          {previews.map((file) => (
            <div key={file.id} id={`html-${file.id}`} tabIndex={-1} className="mt-4 scroll-mt-4">
              <HtmlPreview url={file.url} filename={file.filename} />
            </div>
          ))}
        </div>
        <InitiativeSide initiative={initiative} projectKey={projectKey} />
      </div>
    </div>
  );
}
