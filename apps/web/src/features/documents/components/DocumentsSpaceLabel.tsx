import { parseSpaceKey } from '@/lib/api/endpoints/documents';
import { cn } from '@/lib/utils';
import { useHomeDocumentSpaces } from '../context/documentLinks';
import DocumentsProjectKey from './DocumentsProjectKey';

// Which Docs a page is in, where pages of several share a list: a project's key, or the name of
// the team or the workspace.
export default function DocumentsSpaceLabel({
  spaceKey,
  className,
}: {
  spaceKey: string;
  className?: string;
}) {
  const space = parseSpaceKey(spaceKey);
  const name = useHomeDocumentSpaces().find((one) => one.key === spaceKey)?.name ?? '';
  if (space.kind === 'project') {
    return <DocumentsProjectKey projectRef={space.ref} className={className} />;
  }
  return (
    <span
      dir="auto"
      className={cn('max-w-24 shrink-0 truncate text-xs text-muted-foreground', className)}
    >
      {name}
    </span>
  );
}
