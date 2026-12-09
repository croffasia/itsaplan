'use client';

import { Download, Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { AuditFilter } from './useAuditLog';

export default function AuditLogFilters({
  filter,
  onChange,
  onExport,
  exporting,
}: {
  filter: AuditFilter;
  onChange: (next: AuditFilter) => void;
  onExport: () => void;
  exporting: boolean;
}) {
  const t = useTranslations('zuna.auditLog');
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative min-w-64 flex-1">
        <Search className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={filter.search}
          onChange={(event) => onChange({ ...filter, search: event.target.value })}
          placeholder={t('search')}
          aria-label={t('search')}
          className="ps-8"
        />
      </div>
      <Input
        type="datetime-local"
        value={filter.from}
        onChange={(event) => onChange({ ...filter, from: event.target.value })}
        aria-label={t('from')}
        className="w-auto"
      />
      <Input
        type="datetime-local"
        value={filter.to}
        onChange={(event) => onChange({ ...filter, to: event.target.value })}
        aria-label={t('to')}
        className="w-auto"
      />
      <Button variant="outline" onClick={onExport} disabled={exporting}>
        <Download />
        {t('export')}
      </Button>
    </div>
  );
}
