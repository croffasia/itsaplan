'use client';

import { useTranslations } from 'next-intl';
import type { Initiative } from '@/lib/api/endpoints/initiatives';
import MarkdownEditor from '@/components/common/editor/MarkdownEditor';
import InitiativeSide from './InitiativeSide';

// The initiative's own text: its title and its description as markdown, with its discussion,
// watchers, linked Docs and files beside them. The numbers and the activity feed are the
// Progress tab. In the project `projectKey` the Docs are that project's, its team's and the
// workspace's pages; under Home, the pages of every Docs the person reads.
export default function InitiativeOverview({
  initiative,
  projectKey,
}: {
  initiative: Initiative;
  projectKey: string | null;
}) {
  const t = useTranslations('initiatives');
  const hasDescription = initiative.description.trim().length > 0;

  return (
    // A container query, not a viewport one: the sidebar takes width off this
    // column, so the viewport says nothing about whether the two fit side by side.
    <div className="@container flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="flex flex-col gap-8 p-4 sm:p-6 lg:p-7 @4xl:min-h-0 @4xl:flex-1 @4xl:flex-row @4xl:gap-0 @4xl:p-0">
        <div className="min-w-0 flex-1 @4xl:overflow-y-auto @4xl:p-7">
          <div className="max-w-3xl">
            <h1 className="text-2xl font-semibold tracking-tight">{initiative.title}</h1>
            {hasDescription ? (
              <MarkdownEditor
                className="mt-4 text-sm"
                // The editor reads its content once, at mount: a save has to remount it.
                key={initiative.updatedAt}
                defaultValue={initiative.description}
                editable={false}
              />
            ) : (
              <p className="mt-4 text-sm text-subtle-foreground italic">{t('noDescription')}</p>
            )}
          </div>
        </div>
        <InitiativeSide initiative={initiative} projectKey={projectKey} />
      </div>
    </div>
  );
}
