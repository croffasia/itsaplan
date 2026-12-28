'use client';

import { useParams } from 'next/navigation';
import LegacyRedirect from '@/components/common/LegacyRedirect';
import WorkItemsNoAccess from '@/components/common/page/WorkItemsNoAccess';
import { ApiError } from '@/lib/api/core/client';
import { useIssueQuery } from '@/services/issues.service';
import { issuePath } from '@/utils/paths';

// A bare deep link /issue/:issueId carries neither the team nor the key: the issue
// names its project by id, which the viewer's project list maps to its path.
export default function IssueRedirect() {
  const { issueId } = useParams<{ issueId: string }>();
  const id = Number(issueId);
  const { data, error, isLoading } = useIssueQuery(Number.isNaN(id) ? null : id);

  if (isLoading) return null;
  if (error instanceof ApiError && error.status === 403) {
    return (
      <div className="h-svh">
        <WorkItemsNoAccess />
      </div>
    );
  }
  return (
    <LegacyRedirect
      resolve={({ projects }) => {
        const project = data && projects.find((p) => p.id === data.projectId);
        return project && issuePath(project.workspaceSlug, project.ref, data.sequenceNumber);
      }}
    />
  );
}
