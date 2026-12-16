import { useContext } from 'react';
import { useTranslations } from 'next-intl';
import type { IssueRef } from '@/lib/api/endpoints/issues';
import { issuePath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { ShellCtx } from '@/context/shellContext';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import IssueLink from '@/components/common/IssueLink';
import StateIcon from '@/components/common/StateIcon';

// The parent issues a long breadcrumb leaves out, behind one "…" that lists them from the
// top down with their state and title.
export default function IssueBreadcrumbHidden({
  projectKey,
  ancestors,
}: {
  projectKey: string;
  ancestors: IssueRef[];
}) {
  const t = useTranslations('issue');
  const ws = useWorkspaceSlug();
  const columns = useContext(ShellCtx)?.project?.columns ?? [];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={t('hiddenParents')}
          title={t('hiddenParents')}
          className="shrink-0 rounded px-1 text-muted-foreground hover:text-foreground"
        >
          …
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        {ancestors.map((ancestor) => {
          const column = columns.find((c) => c.id === ancestor.columnId);
          return (
            <DropdownMenuItem key={ancestor.id} asChild>
              <IssueLink
                issueId={ancestor.id}
                href={issuePath(ws, projectKey, ancestor.sequenceNumber)}
              >
                {column && <StateIcon stateType={column.stateType} color={column.color} />}
                <span className="shrink-0 text-muted-foreground tabular-nums">
                  {ancestor.identifier}
                </span>
                <span dir="auto" className="truncate">
                  {ancestor.title}
                </span>
              </IssueLink>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
