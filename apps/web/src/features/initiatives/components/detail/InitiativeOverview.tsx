'use client';

import { useTranslations } from 'next-intl';
import { useProjectFeatures } from '@/hooks/useProjectFeatures';
import type { Initiative } from '@/lib/api/endpoints/initiatives';
import MarkdownEditor from '@/components/common/editor/MarkdownEditor';
import InitiativeAttachments from './InitiativeAttachments';
import InitiativeDocuments from './InitiativeDocuments';

// The initiative's own text: its title and its description as markdown, with its
// linked Docs and its files beside them. The numbers and the activity feed are the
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
  const features = useProjectFeatures();
  const hasDescription = initiative.description.trim().length > 0;

  return (
    // A container query, not a viewport one: the sidebar takes width off this
    // column, so the viewport says nothing about whether the two fit side by side.
    <div className="@container w-full p-4 sm:p-6 lg:p-7">
      <div className="flex flex-col gap-8 @4xl:flex-row">
        <div className="max-w-3xl min-w-0 flex-1">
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
            <p className="mt-4 text-sm text-muted-foreground/60 italic">{t('noDescription')}</p>
          )}
        </div>
        <aside className="flex flex-col gap-6 @4xl:ms-auto @4xl:w-88 @4xl:shrink-0">
          {(projectKey == null || features.documents) && (
            <InitiativeDocuments
              projectKey={projectKey}
              initiativeId={initiative.id}
              editable={initiative.editable}
            />
          )}
          <InitiativeAttachments initiativeId={initiative.id} canEdit={initiative.editable} />
        </aside>
      </div>
    </div>
  );
}
