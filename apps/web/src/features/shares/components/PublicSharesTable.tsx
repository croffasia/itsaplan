import { useTranslations } from 'next-intl';
import { Table, TableBody, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { ShareRow } from '../utils/shareRows';
import PublicShareRow from './PublicShareRow';

const HEAD = 'px-3 text-xs font-medium text-muted-foreground';

export default function PublicSharesTable({
  projectKey,
  rows,
}: {
  projectKey: string;
  rows: ShareRow[];
}) {
  const t = useTranslations('common.share');
  const tCommon = useTranslations('common');

  return (
    <Table className="min-w-[900px] table-fixed">
      <colgroup>
        <col />
        <col className="w-40" />
        <col className="w-[22%]" />
        <col className="w-52" />
        <col className="w-20" />
      </colgroup>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className={HEAD}>{tCommon('name')}</TableHead>
          <TableHead className={HEAD}>{t('overviewType')}</TableHead>
          <TableHead className={HEAD}>{t('overviewAlsoShows')}</TableHead>
          <TableHead className={HEAD}>{t('expiry')}</TableHead>
          <TableHead />
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <PublicShareRow key={`${row.kind}-${row.id}`} projectKey={projectKey} row={row} />
        ))}
      </TableBody>
    </Table>
  );
}
