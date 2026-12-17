import { useRef, type MouseEvent } from 'react';
import { useIssueRefs } from '@/context/issueRefs';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { issuePath, splitProjectRef } from '@/utils/paths';
import SourceMark from '@/components/common/git/SourceMark';
import type { ResolvedLinkPreview } from './resolveLinkPreview';
import { useLinkPreviewQuery } from './useLinkPreviewQuery';
import { useOpenIssueRef } from './useOpenIssueRef';

// The link an issue identifier is drawn as in read-only text: the state colour, the
// identifier and the title, read through the same query as the hover card. On a public share page they come
// from the share, and the chip opens the issue under it.
export default function IssueRefChip({
  projectRef,
  sequence,
}: {
  projectRef: string;
  sequence: number;
}) {
  const { shared } = useIssueRefs();
  const ws = useWorkspaceSlug();
  const path = issuePath(ws, projectRef, sequence);
  const openIssueRef = useOpenIssueRef();
  const { data, isError } = useLinkPreviewQuery(
    shared ? undefined : new URL(path, window.location.origin).href,
  );
  // The query hides an internal preview while it revalidates, which the hover card
  // starts on every open. The chip keeps what it showed until the answer is a failure.
  const shown = useRef<ResolvedLinkPreview | undefined>(undefined);
  if (data) shown.current = data;
  if (isError) shown.current = undefined;
  const preview = shown.current;
  const id = `${splitProjectRef(projectRef).key}-${sequence}`;
  // The editor leaves the chip's events to it, so a plain click is handled here; a modified
  // one keeps the browser's new tab or window.
  const open = (e: MouseEvent) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    openIssueRef(path, { projectRef, sequence });
  };

  if (shared) {
    const issue = shared.issues.get(sequence);
    const content = (
      <>
        {issue && <span className="issue-ref-dot" style={{ backgroundColor: issue.state.color }} />}
        <span className="issue-ref-id">{id}</span>
        {issue && <span className="issue-ref-title">{issue.title}</span>}
      </>
    );
    return issue ? (
      <a href={shared.href(issue.id)} className="issue-ref" title={issue.state.name}>
        {content}
      </a>
    ) : (
      <span className="issue-ref">{content}</span>
    );
  }

  return (
    <a href={path} className="issue-ref" onClick={open}>
      {preview?.status && (
        <span className="issue-ref-dot" style={{ backgroundColor: preview.status.color }} />
      )}
      {preview?.source && (
        <SourceMark source={preview.source} className="issue-ref-host text-current" />
      )}
      <span className="issue-ref-id">{id}</span>
      {preview?.issueTitle && <span className="issue-ref-title">{preview.issueTitle}</span>}
    </a>
  );
}
