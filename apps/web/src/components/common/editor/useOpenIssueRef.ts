import { useContext } from 'react';
import { useRouter } from 'next/navigation';
import { IssuePanelOpenerCtx } from '@/context/issuePanelContext';
import { ShellCtx } from '@/context/shellContext';
import { useFetchIssueBySeq } from '@/services/issues.service';
import type { IssueRefTarget } from './issueRefDecorations';

// Opens an issue a text names: in the issue side panel when the text is in it and the issue
// is of the panel's project, otherwise on its page.
export function useOpenIssueRef() {
  const router = useRouter();
  const openInPanel = useContext(IssuePanelOpenerCtx);
  const panelProjectRef = useContext(ShellCtx)?.project?.project.ref;
  const fetchIssueBySeq = useFetchIssueBySeq();
  return (href: string, issue: IssueRefTarget | null) => {
    if (!openInPanel || !issue || issue.projectRef !== panelProjectRef) {
      router.push(href);
      return;
    }
    fetchIssueBySeq(issue.projectRef, issue.sequence).then(
      (found) => openInPanel(found.id),
      () => router.push(href),
    );
  };
}
