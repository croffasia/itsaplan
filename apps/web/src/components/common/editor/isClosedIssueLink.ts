import { internalLinkTarget } from './internalLinkTarget';

// Whether a link opens an issue of one of `closedRefs`, the projects whose work items the reader
// cannot read.
export function isClosedIssueLink(href: string, origin: string, closedRefs: readonly string[]) {
  if (!URL.canParse(href, origin)) return false;
  const url = new URL(href, origin);
  const target = url.origin === origin ? internalLinkTarget(url) : null;
  return target?.kind === 'issue' && closedRefs.includes(target.projectKey);
}
