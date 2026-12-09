'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { auditCsv } from './auditCsv';
import AuditEventDialog from './AuditEventDialog';
import AuditLogFilters from './AuditLogFilters';
import AuditLogRow from './AuditLogRow';
import { useAuditLog, type AuditEvent, type AuditFilter } from './useAuditLog';

const EMPTY: AuditFilter = { search: '', from: '', to: '' };

// The search, the period, the export and the events of one log, newest first.
export default function AuditLogTable({ path, all = false }: { path: string; all?: boolean }) {
  const t = useTranslations('zuna.auditLog');
  const tColumns = useTranslations('sections.previews.auditLog.columns');
  const [filter, setFilter] = useState(EMPTY);
  const debounced = useDebouncedValue(filter, 300);
  const log = useAuditLog(path, debounced, all);
  const [opened, setOpened] = useState<AuditEvent | null>(null);
  const events = log.data?.pages.flatMap((page) => page.items) ?? [];

  // The export holds every page of the current filter, so it loads the rest first.
  const [exporting, setExporting] = useState(false);
  async function exportCsv() {
    setExporting(true);
    try {
      let result = log;
      while (result.hasNextPage) result = await result.fetchNextPage();
      const items = result.data?.pages.flatMap((page) => page.items) ?? [];
      const url = URL.createObjectURL(new Blob([auditCsv(items)], { type: 'text/csv' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      URL.revokeObjectURL(url);
      toast.success(t('exported', { count: items.length }));
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-4">
      <AuditLogFilters
        filter={filter}
        onChange={setFilter}
        onExport={() => void exportCsv()}
        exporting={exporting || events.length === 0}
      />
      {log.isPending ? (
        <Skeleton className="h-64 w-full" />
      ) : events.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">{t('empty')}</p>
      ) : (
        <Table className="min-w-[900px] table-fixed">
          <TableHeader>
            <TableRow>
              <TableHead className="w-[14%]">{tColumns('time')}</TableHead>
              <TableHead className="w-[20%]">{tColumns('actor')}</TableHead>
              <TableHead className="w-[30%]">{tColumns('action')}</TableHead>
              <TableHead className="w-[18%]">{tColumns('where')}</TableHead>
              <TableHead className="w-[18%]">{tColumns('from')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {events.map((event) => (
              <AuditLogRow key={event.id} event={event} onOpen={() => setOpened(event)} />
            ))}
          </TableBody>
        </Table>
      )}
      {log.hasNextPage && (
        <div className="flex justify-center">
          <Button
            variant="outline"
            onClick={() => void log.fetchNextPage()}
            disabled={log.isFetchingNextPage}
          >
            {t('more')}
          </Button>
        </div>
      )}
      <AuditEventDialog event={opened} onClose={() => setOpened(null)} />
    </div>
  );
}
