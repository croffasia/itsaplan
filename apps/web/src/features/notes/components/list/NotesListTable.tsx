import { useTranslations } from 'next-intl';
import { Table, TableBody, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import SortableTableHead from '@/components/common/SortableTableHead';
import type { NoteBoardListSort } from '@/lib/api/endpoints/noteBoards';
import type { ListedNoteBoard } from '../../hooks/useNotesList';
import NotesListRow from './NotesListRow';

type ColumnKey = 'name' | 'team' | 'project' | 'access' | 'createdBy' | 'updated';

const HOME_COLUMNS: { key: ColumnKey; sort?: NoteBoardListSort; width: string }[] = [
  { key: 'name', sort: 'name', width: 'w-[27%]' },
  { key: 'team', sort: 'team', width: 'w-[14%]' },
  { key: 'project', sort: 'project', width: 'w-[17%]' },
  { key: 'access', width: 'w-[11%]' },
  { key: 'createdBy', sort: 'createdBy', width: 'w-[15%]' },
  { key: 'updated', sort: 'updated', width: 'w-[12%]' },
];

// In a project every row is of that project.
const PROJECT_COLUMNS: typeof HOME_COLUMNS = [
  { key: 'name', sort: 'name', width: 'w-[44%]' },
  { key: 'access', width: 'w-[15%]' },
  { key: 'createdBy', sort: 'createdBy', width: 'w-[22%]' },
  { key: 'updated', sort: 'updated', width: 'w-[15%]' },
];

export default function NotesListTable({
  home,
  rows,
  sort,
  dir,
  onSort,
}: {
  home: boolean;
  rows: ListedNoteBoard[];
  sort: NoteBoardListSort;
  dir: 'asc' | 'desc';
  onSort: (key: NoteBoardListSort) => void;
}) {
  const t = useTranslations('notes');
  const columns = home ? HOME_COLUMNS : PROJECT_COLUMNS;

  return (
    <div className="overflow-x-auto">
      <Table className={home ? 'min-w-[880px] table-fixed' : 'min-w-[640px] table-fixed'}>
        <colgroup>
          {columns.map((col) => (
            <col key={col.key} className={col.width} />
          ))}
          <col className="w-12" />
        </colgroup>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {columns.map(({ key, sort: by }) => (
              <SortableTableHead
                key={key}
                label={t(`columns.${key}`)}
                sorted={by === sort}
                dir={dir}
                onSort={by && (() => onSort(by))}
              />
            ))}
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <NotesListRow key={row.board.id} home={home} row={row} />
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
