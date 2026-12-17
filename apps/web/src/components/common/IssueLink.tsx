import { useContext, type ComponentProps } from 'react';
import Link from 'next/link';
import { IssuePanelOpenerCtx } from '@/context/issuePanelContext';

// A link to an issue's page. In the issue side panel a plain click opens the issue there; a
// click that asks for a new tab or window follows the address.
export default function IssueLink({
  issueId,
  onClick,
  ...props
}: ComponentProps<typeof Link> & { issueId: number }) {
  const openInPanel = useContext(IssuePanelOpenerCtx);
  return (
    <Link
      {...props}
      onClick={(event) => {
        onClick?.(event);
        if (!openInPanel || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
          return;
        event.preventDefault();
        openInPanel(issueId);
      }}
    />
  );
}
