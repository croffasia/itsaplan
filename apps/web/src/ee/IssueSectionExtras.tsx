'use client';

import type { IssueWithWatchers } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { IssueSectionExtras as CoreIssueSectionExtras } from '@/ce';
import IssueThreadSummary from './thread-summary/IssueThreadSummary';
import proEdition from './proEdition';

export default function IssueSectionExtras(props: {
  project: ProjectDetail;
  issue: IssueWithWatchers;
}) {
  if (!proEdition) return <CoreIssueSectionExtras {...props} />;
  return <IssueThreadSummary {...props} />;
}
