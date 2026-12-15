import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Minus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRelativeTime } from '@/context/relativeTimeContext';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { ACCESS_ICON } from '@/components/common/access/accessVisibility';
import Avatar from '@/components/common/Avatar';
import TeamMark from '@/components/common/TeamMark';
import { TableCell, TableRow } from '@/components/ui/table';
import type { ListedNoteBoard } from '../../hooks/useNotesList';
import { noteBoardPath } from '../../utils/noteBoardPath';
import NotesListRowMenu from './NotesListRowMenu';

// The whole row opens the board; the name is also a real anchor so middle/cmd-click opens it in
// a new tab. Under Home the row also names the board's team and project.
export default function NotesListRow({ home, row }: { home: boolean; row: ListedNoteBoard }) {
  const t = useTranslations('notes');
  const router = useRouter();
  const ws = useWorkspaceSlug();
  const relative = useRelativeTime();
  const { board, project } = row;
  const { creator } = board;
  const href = noteBoardPath(ws, home, project.ref, board.id);
  const AccessIcon = ACCESS_ICON[board.visibility];

  return (
    <TableRow className="cursor-pointer" onClick={() => router.push(href)}>
      <TableCell className="px-3 py-3">
        <Link
          href={href}
          onClick={(e) => e.stopPropagation()}
          dir="auto"
          className="block min-w-0 truncate text-sm font-medium"
        >
          {board.name}
        </Link>
      </TableCell>
      {home && (
        <>
          <TableCell className="px-3 py-3">
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <TeamMark name={project.teamName} image={project.teamImage} small />
              <span dir="auto" className="truncate">
                {project.teamName}
              </span>
            </div>
          </TableCell>
          <TableCell className="px-3 py-3">
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <span dir="ltr" className="shrink-0 font-mono text-xs text-muted-foreground">
                {project.key}
              </span>
              <span dir="auto" className="truncate">
                {project.name}
              </span>
            </div>
          </TableCell>
        </>
      )}
      <TableCell className="px-3 py-3">
        <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <AccessIcon className="size-3.5 shrink-0" />
          {t(`visibility.${board.visibility}`)}
        </span>
      </TableCell>
      <TableCell className="px-3 py-3">
        {creator ? (
          <span className="flex min-w-0 items-center gap-1.5 text-sm">
            <Avatar name={creator.name} image={creator.image} />
            <span dir="auto" className="truncate text-muted-foreground">
              {creator.name}
            </span>
          </span>
        ) : (
          <Minus className="size-3.5 text-muted-foreground" />
        )}
      </TableCell>
      <TableCell className="px-3 py-3 text-sm text-muted-foreground">
        {relative(board.updatedAt)}
      </TableCell>
      {/* The menu's dialogs render in a portal, but their clicks still bubble to the row. */}
      <TableCell className="px-1 py-1.5" onClick={(e) => e.stopPropagation()}>
        {(board.canEdit || board.canDelete) && <NotesListRowMenu row={row} />}
      </TableCell>
    </TableRow>
  );
}
