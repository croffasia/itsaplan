'use client';

import type { CSSProperties } from 'react';
import { Direction } from 'radix-ui';
import { useTranslations } from 'next-intl';
import type { Initiative } from '@/lib/api/endpoints/initiatives';
import ResizeGrip from '@/components/common/ResizeGrip';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { usePersistedWidth } from '@/hooks/usePersistedWidth';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { useProjectFeatures } from '@/hooks/useProjectFeatures';
import { useDiscussionQuery } from '@/services/discussions.service';
import { qk } from '@/services/queryKeys';
import { revScope } from '@/utils/revScopes';
import InitiativeAttachments from './InitiativeAttachments';
import InitiativeDiscussion from './InitiativeDiscussion';
import InitiativeDocuments from './InitiativeDocuments';
import InitiativeWatchers from './InitiativeWatchers';

// The column beside an initiative's text, as wide as the viewer dragged it, one width for every
// initiative. Stacked under the text it takes the full width.
export default function InitiativeSide({
  initiative,
  projectKey,
}: {
  initiative: Initiative;
  projectKey: string | null;
}) {
  const t = useTranslations('initiatives');
  const tCommon = useTranslations('common');
  const tDiscussions = useTranslations('discussions');
  const direction = Direction.useDirection();
  const features = useProjectFeatures();
  const { width, setWidth } = usePersistedWidth('initiative-side-width', 420, 320, 640);
  const comments = useDiscussionQuery({ kind: 'initiative', id: initiative.id }).data?.comments;
  useLiveRefresh({
    scope: revScope.initiative(initiative.id),
    targets: [qk.discussion('initiative', initiative.id)],
  });

  return (
    <aside
      style={{ '--initiative-side-w': `${width}px` } as CSSProperties}
      className="relative flex flex-col @4xl:w-(--initiative-side-w) @4xl:shrink-0 @4xl:py-5 @4xl:pe-7"
    >
      {/* The column grows towards the text, so the pointer moving away from the edge it
          sits on is what widens it. */}
      <ResizeGrip
        label={tCommon('resizeSidePanel')}
        className="absolute inset-y-0 start-0 -ms-3 hidden @4xl:block"
        onDrag={(deltaX) => setWidth(width + (direction === 'rtl' ? deltaX : -deltaX))}
      />
      <Tabs defaultValue="info" className="flex min-h-0 flex-1 flex-col">
        <TabsList variant="line">
          <TabsTrigger value="info">{t('side.info')}</TabsTrigger>
          <TabsTrigger value="discussion">
            {tDiscussions('section')}
            {comments != null && (
              <span className="text-[11px] font-normal text-muted-foreground tabular-nums">
                {comments}
              </span>
            )}
          </TabsTrigger>
        </TabsList>
        <TabsContent
          value="info"
          className="mt-3 flex flex-col gap-6 @4xl:min-h-0 @4xl:overflow-y-auto"
        >
          <InitiativeWatchers initiativeId={initiative.id} />
          {(projectKey == null || features.documents) && (
            <InitiativeDocuments
              projectKey={projectKey}
              initiativeId={initiative.id}
              editable={initiative.editable}
            />
          )}
          <InitiativeAttachments initiativeId={initiative.id} canEdit={initiative.editable} />
        </TabsContent>
        <TabsContent value="discussion" className="mt-2 flex min-h-0 flex-1 flex-col">
          <InitiativeDiscussion initiativeId={initiative.id} workspaceId={initiative.workspaceId} />
        </TabsContent>
      </Tabs>
    </aside>
  );
}
