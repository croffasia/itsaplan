import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { Initiative } from '@/lib/api/endpoints/initiatives';
import { TableCell, TableRow } from '@/components/ui/table';
import { useSetInitiativeFavorite } from '@/services/initiatives.service';
import InitiativeFavoriteButton from '../shared/InitiativeFavoriteButton';
import InitiativeGlobalChip from '../shared/InitiativeGlobalChip';
import type { InitiativeColumn } from '../../utils/initiativesDisplay';
import { useInitiativeHref } from '../../hooks/useInitiativeHref';
import { daysLate } from '../../utils/initiativeTimeline';
import InitiativeCell from './InitiativeCell';

// The whole row navigates to the initiative, under Home when the list is there (`home`); the
// title is also a real anchor so middle/cmd-click opens it in a new tab. A global initiative
// shows its Global chip beside the name unless the team column shows it.
export default function InitiativeRow({
  initiative,
  columns,
  today,
  home,
}: {
  initiative: Initiative;
  columns: InitiativeColumn[];
  today: Date;
  home: boolean;
}) {
  const router = useRouter();
  const setFavorite = useSetInitiativeFavorite();
  const global = initiative.teamId == null;
  const href = useInitiativeHref(home)(initiative.id);
  const late = daysLate(initiative, today) > 0;
  const cell = 'px-3 py-2.5 align-middle';

  return (
    <TableRow className="group/item cursor-pointer" onClick={() => router.push(href)}>
      <TableCell className={`${cell} whitespace-normal`}>
        <div className="flex min-w-0 items-center gap-2">
          <Link
            href={href}
            dir="auto"
            onClick={(e) => e.stopPropagation()}
            className="min-w-0 truncate text-sm font-medium"
          >
            {initiative.title}
          </Link>
          {global && !columns.includes('team') && (
            <InitiativeGlobalChip projects={initiative.projects} />
          )}
          <div className="ms-auto shrink-0">
            <InitiativeFavoriteButton
              favorite={initiative.favorite}
              disabled={setFavorite.isPending}
              revealOnHover
              onToggle={() =>
                setFavorite.mutate({ id: initiative.id, favorite: !initiative.favorite })
              }
            />
          </div>
        </div>
      </TableCell>
      {columns.map((column) => (
        <TableCell key={column} className={cell}>
          <InitiativeCell column={column} initiative={initiative} late={late} />
        </TableCell>
      ))}
    </TableRow>
  );
}
