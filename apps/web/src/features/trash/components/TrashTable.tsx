import { useTranslations } from 'next-intl';
import type { TrashItem } from '@/lib/api/endpoints/trash';
import { Table, TableBody, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import TrashRow from './TrashRow';

const HEAD = 'px-3 text-xs font-medium text-muted-foreground';

export default function TrashTable({
  projectKey,
  items,
  onDelete,
}: {
  projectKey: string;
  items: TrashItem[];
  onDelete: (item: TrashItem) => void;
}) {
  const t = useTranslations('trash');
  const tCommon = useTranslations('common');

  return (
    <Table className="min-w-[760px] table-fixed">
      <colgroup>
        <col />
        <col className="w-36" />
        <col className="w-44" />
        <col className="w-44" />
        <col className="w-24" />
      </colgroup>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className={HEAD}>{tCommon('name')}</TableHead>
          <TableHead className={HEAD}>{t('columnType')}</TableHead>
          <TableHead className={HEAD}>{t('columnDeletedBy')}</TableHead>
          <TableHead className={HEAD}>{t('columnDeletedAt')}</TableHead>
          <TableHead />
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((item) => (
          <TrashRow
            key={`${item.kind}-${item.id}`}
            projectKey={projectKey}
            item={item}
            onDelete={onDelete}
          />
        ))}
      </TableBody>
    </Table>
  );
}
