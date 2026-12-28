'use client';

import type { ReactNode } from 'react';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { useIssueQuery } from '@/services/issues.service';
import { useProjectQuery } from '@/services/projects.service';
import { qk } from '@/services/queryKeys';
import { revScope } from '@/utils/revScopes';
import { useIssueEdits } from '@/hooks/useIssueEdits';
import { fieldDefsForType } from '@/utils/fieldDefs';
import IssueQuickProperties from './IssueQuickProperties';

// The quick row of an issue shown away from the issue, above its discussion: it loads the
// issue and its project itself. `fallback` stands in until both arrive. `readOnly` is the
// caller's, which knows whether the issue and its project still take edits.
export default function IssueQuickPropertiesById({
  projectRef,
  issueId,
  fallback,
  readOnly,
  className,
}: {
  projectRef: string;
  issueId: number;
  fallback: ReactNode;
  readOnly: boolean;
  className?: string;
}) {
  const project = useProjectQuery(projectRef).data;
  const issue = useIssueQuery(issueId).data ?? null;
  const { patch, setField, toggleLabel } = useIssueEdits(projectRef, issueId, issue);
  useLiveRefresh({ scope: revScope.issue(issueId), targets: [qk.issue(issueId)] });

  if (!project || !issue) return fallback;
  return (
    <IssueQuickProperties
      project={project}
      issue={issue}
      fieldDefs={fieldDefsForType(project.customFields, issue.typeId)}
      onPatch={patch}
      onSetField={setField}
      onToggleLabel={toggleLabel}
      readOnly={readOnly}
      className={className}
    />
  );
}
