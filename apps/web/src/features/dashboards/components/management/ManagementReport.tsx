import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { ManagementFilters } from '@/lib/api/endpoints/analytics';
import { downloadBlob } from '@/utils/chartExport';
import { issueInitiatives } from '@/utils/project';
import { useManagementQuery } from '../../services/analytics.service';
import { managementTotals } from '../../utils/management';
import { managementCsv } from '../../utils/managementCsv';
import ManagementSummary from './ManagementSummary';
import ManagementTable from './ManagementTable';
import ManagementSelect from './ManagementSelect';

export default function ManagementReport({ project }: { project: ProjectDetail }) {
  const t = useTranslations('dashboards');
  const config = project.project;
  const [range, setRange] = useState<ManagementFilters>({});
  const [member, setMember] = useState('');
  const filters = {
    ...range,
    initiativeId: config.initiativesEnabled ? range.initiativeId : undefined,
  };
  const initiatives = useMemo(
    () => (config.initiativesEnabled ? issueInitiatives(project) : []),
    [project, config.initiativesEnabled],
  );
  const invalid = Boolean(filters.from && filters.to && filters.from > filters.to);
  const { data, isError, isLoading, fetchStatus } = useManagementQuery(config, filters, !invalid);
  const people = (data?.people ?? []).filter((p) => p.assigned || config.timeLoggingEnabled);
  const totals = managementTotals(people);
  const rows = member ? people.filter((p) => (p.userId ?? '-') === member) : people;
  const ready = !invalid && !isError && fetchStatus === 'idle' && rows.length > 0;

  function update(next: ManagementFilters) {
    setRange({ ...range, ...next });
  }

  function download() {
    const csv = managementCsv(rows, totals, config, filters);
    downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), config.ref + '-report.csv');
  }

  return (
    <>
      <div className="grid grid-cols-2 items-end gap-3 text-xs text-muted-foreground md:flex">
        {(['from', 'to'] as const).map((key) => (
          <label key={key} className="grid min-w-0 gap-1">
            {t(`management.${key}`)}
            <Input
              type="date"
              dir="ltr"
              className="text-foreground"
              value={range[key] ?? ''}
              onChange={(event) => update({ [key]: event.target.value || undefined })}
            />
          </label>
        ))}
        {config.initiativesEnabled && (
          <ManagementSelect
            label={t('initiative.label')}
            all={t('burnup.wholeProject')}
            value={range.initiativeId?.toString() ?? ''}
            options={initiatives.map((i) => ({ id: String(i.id), name: i.title }))}
            onSelect={(id) => update({ initiativeId: Number(id) || undefined })}
          />
        )}
        <ManagementSelect
          label={t('management.member')}
          all={t('management.everyone')}
          value={member}
          options={people.map((p) => ({
            id: p.userId ?? '-',
            name: p.name ?? t('defaultWidgets.unassigned'),
          }))}
          onSelect={setMember}
        />
        <Button
          variant="outline"
          className="col-span-full text-foreground"
          disabled={!ready}
          onClick={download}
        >
          <Download />
          {t('management.export')}
        </Button>
      </div>
      {invalid ? (
        <p role="alert">{t('management.invalidRange')}</p>
      ) : isLoading ? (
        <Skeleton className="h-48" />
      ) : isError ? (
        <p role="alert">{t('loadFailed')}</p>
      ) : !rows.length ? (
        <p className="py-8 text-center text-sm text-muted-foreground">{t('recentIssues.empty')}</p>
      ) : (
        <>
          <ManagementSummary project={config} totals={member ? managementTotals(rows) : totals} />
          <ManagementTable project={config} rows={rows} totals={totals} />
          <p className="text-xs leading-relaxed text-muted-foreground">
            {t('management.scope')} {t('management.shares')}
          </p>
        </>
      )}
    </>
  );
}
