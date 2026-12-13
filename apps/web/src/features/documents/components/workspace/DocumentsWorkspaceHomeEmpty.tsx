'use client';

import { useTranslations } from 'next-intl';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { viewerCan } from '@/utils/permissions';
import type { useDocumentsOfWorkspace } from '../../hooks/useDocumentsOfWorkspace';
import DocumentsWorkspaceEmptyArt from './DocumentsWorkspaceEmptyArt';
import DocumentsWorkspaceHomeEmptyActions from './DocumentsWorkspaceHomeEmptyActions';

// A workspace's or team's Docs home with no pages: the ways to write the first one, in the
// projects the user may add pages to.
export default function DocumentsWorkspaceHomeEmpty({
  projects,
}: {
  projects: ReturnType<typeof useDocumentsOfWorkspace>['projects'];
}) {
  const t = useTranslations('documents');
  const creatable = projects
    .filter(({ access }) => viewerCan(access, 'documents', 'create'))
    .map(({ project }) => project);
  let title = t('emptyTitle');
  let description = t('home.emptyReadOnly');
  if (projects.length === 0) {
    title = t('workspace.emptyTitle');
    description = t('workspace.emptyHint');
  } else if (creatable.length > 0) {
    description = t('emptyDescription');
  }

  return (
    <Empty className="gap-5 p-0 pb-10 md:p-0 md:pb-10">
      <EmptyHeader>
        <EmptyMedia>
          <DocumentsWorkspaceEmptyArt />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      {creatable.length > 0 && <DocumentsWorkspaceHomeEmptyActions creatable={creatable} />}
    </Empty>
  );
}
