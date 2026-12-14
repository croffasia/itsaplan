'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import IssuePickerDialog from '@/components/common/overlay/IssuePickerDialog';
import { parseSpaceKey } from '@/lib/api/endpoints/documents';
import { useProjectsQuery } from '@/services/projects.service';
import { useTeamsQuery } from '@/services/teams.service';
import { splitProjectRef } from '@/utils/paths';
import {
  useDocumentIssueLinksQuery,
  useLinkDocumentIssue,
  useUnlinkDocumentIssue,
} from '../../services/documents.service';
import DocumentDetailsSection from './DocumentDetailsSection';
import DocumentWorkItemRow from './DocumentWorkItemRow';

// The work items that use this page as context. A page of a team's own Docs or of the workspace's
// links work items of several projects.
export default function DocumentDetailsWorkItems({
  spaceKey,
  documentId,
  canLink,
}: {
  spaceKey: string;
  documentId: number;
  canLink: boolean;
}) {
  const t = useTranslations('documents');
  const [pickerOpen, setPickerOpen] = useState(false);
  const links = useDocumentIssueLinksQuery(spaceKey, documentId);
  const link = useLinkDocumentIssue();
  const unlink = useUnlinkDocumentIssue();
  const linkedIds = new Set((links.data ?? []).map((item) => item.issueId));
  const space = parseSpaceKey(spaceKey);
  const projects = useProjectsQuery().data;
  const teamRef = useTeamsQuery().data?.find(
    (team) => space.kind === 'team' && team.id === space.teamId,
  )?.ref;
  const projectRefOf = (projectId: number) =>
    space.kind === 'project'
      ? space.ref
      : (projects?.find((project) => project.id === projectId)?.ref ?? '');
  // A team's page takes the work items of the team's projects, the workspace's those of any.
  const reachable = (projectRef: string) =>
    space.kind !== 'team' || splitProjectRef(projectRef).teamRef === teamRef;

  return (
    <DocumentDetailsSection
      id="work"
      title={t('linkWorkItem.tab')}
      action={
        canLink && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1.5 text-muted-foreground"
            disabled={link.isPending}
            onClick={() => setPickerOpen(true)}
          >
            <Plus />
            {t('linkWorkItem.add')}
          </Button>
        )
      }
    >
      {links.isLoading ? (
        <div className="space-y-1" aria-hidden>
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
        </div>
      ) : links.isError ? (
        <button
          type="button"
          className="block w-full rounded-md p-4 text-center text-sm text-destructive outline-1 -outline-offset-1 outline-destructive/40 outline-dashed"
          onClick={() => void links.refetch()}
        >
          {t('linkWorkItem.loadFailed')}
        </button>
      ) : links.data?.length ? (
        <ul>
          {links.data.map((item) => (
            <DocumentWorkItemRow
              key={item.issueId}
              projectRef={projectRefOf(item.projectId)}
              item={item}
              removing={unlink.isPending && unlink.variables?.issueId === item.issueId}
              disabled={unlink.isPending}
              onRemove={
                canLink
                  ? () =>
                      unlink.mutate({
                        documentId,
                        issueId: item.issueId,
                        documentKey: spaceKey,
                        projectKey: projectRefOf(item.projectId),
                      })
                  : undefined
              }
            />
          ))}
        </ul>
      ) : (
        <p className="rounded-md p-4 text-center text-sm text-muted-foreground outline-1 -outline-offset-1 outline-input outline-dashed">
          {t('linkWorkItem.empty')}
        </p>
      )}

      {pickerOpen && (
        <IssuePickerDialog
          projectKey={space.kind === 'project' ? spaceKey : null}
          title={t('linkWorkItem.selectIssue')}
          prompt={t('linkWorkItem.searchIssues')}
          exclude={(hit, projectRef) => linkedIds.has(hit.id) || !reachable(projectRef)}
          onClose={() => setPickerOpen(false)}
          onPick={(hit, projectRef) => {
            void link
              .mutateAsync({
                documentId,
                issueId: hit.id,
                documentKey: spaceKey,
                projectKey: projectRef,
              })
              .then(() => setPickerOpen(false))
              .catch(() => undefined);
          }}
        />
      )}
    </DocumentDetailsSection>
  );
}
