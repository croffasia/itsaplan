'use client';

import type { ReactNode } from 'react';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { useIssueQuery } from '@/services/issues.service';
import { useProjectQuery } from '@/services/projects.service';
import { qk } from '@/services/queryKeys';
import { revScope } from '@/utils/revScopes';
import { useIssueEdits } from '@/hooks/useIssueEdits';
import { usePermissions } from '@/hooks/usePermissions';
import { fieldDefsForType } from '@/utils/fieldDefs';
import IssueQuickProperties from './IssueQuickProperties';

// The quick row of an issue shown away from the issue, above its discussion: it loads the
// issue and its project itself. `fallback` stands in until both arrive.
export default function IssueQuickPropertiesById({
  projectRef,
  issueId,
  fallback,
  className,
}: {
  projectRef: string;
  issueId: number;
  fallback: ReactNode;
  className?: string;
}) {
  const project = useProjectQuery(projectRef).data;
  const issue = useIssueQuery(issueId).data ?? null;
  const { can } = usePermissions(project);
  const { patch, setField, toggleLabel } = useIssueEdits(projectRef, issueId, issue);
  useLiveRefresh({ scope: revScope.issue(issueId), targets: [qk.issue(issueId)] });

  if (!project || !issue) return fallback;
  const canEdit = can('work_items', 'edit') && !project.project.archivedAt && !issue.archivedAt;
  return (
    <IssueQuickProperties
      project={project}
      issue={issue}
      fieldDefs={fieldDefsForType(project.customFields, issue.typeId)}
      onPatch={patch}
      onSetField={setField}
      onToggleLabel={toggleLabel}
      readOnly={!canEdit}
      className={className}
    />
  );
}
