import { useMemo, useState } from 'react';
import { Download, Settings2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import SectionPageView from '@/components/common/page/SectionPageView';
import LoadFailed from '@/components/common/page/LoadFailed';
import ListPager from '@/components/common/ListPager';
import { usePaging } from '@/hooks/usePaging';
import type { Responsibility } from '@/lib/api/endpoints/responsibilities';
import { useResponsibilities } from '../services/responsibilities.service';
import { emptyFilters, matches } from '../utils/matrix';
import { matrixCsv, downloadMatrix } from '../utils/csv';
import MatrixSettings from './MatrixSettings';
import MatrixAssignment from './MatrixAssignment';
import MatrixFilters from './MatrixFilters';
import MatrixTable from './MatrixTable';

export default function ResponsibilitiesView({ workspaceId }: { workspaceId: number }) {
  const t = useTranslations('responsibilities');
  const c = useTranslations('common');
  const { query, projects, changed } = useResponsibilities(workspaceId);
  const [filters, setFilters] = useState(emptyFilters);
  const [configuring, setConfiguring] = useState(false);
  const [edit, setEdit] = useState<{
    issueId: number;
    role: Responsibility;
    fieldId: number | null;
  } | null>(null);
  const paging = usePaging(25);
  const active = useMemo(() => projects.filter((p) => p.config.enabled), [projects]);
  const configurable = projects.filter((p) => p.canConfigure);
  const initial = filters.project
    ? configurable.find((p) => String(p.id) === filters.project)
    : configurable[0];
  const rows = useMemo(
    () =>
      active
        .flatMap((project) => project.issues.map((issue) => ({ project, issue })))
        .filter((row) => matches(row, filters)),
    [active, filters],
  );
  const editing =
    edit &&
    rows.find((r) => r.issue.id === edit.issueId && r.project.config[edit.role] === edit.fieldId);
  const exportRows = () => {
    const headers = [
      t('project'),
      t('issue'),
      t('status'),
      t('initiative'),
      t('framework'),
      t('responsible'),
      t('outcome'),
      t('consulted'),
      t('informed'),
    ];
    downloadMatrix(
      matrixCsv(rows, headers, {
        missing: t('missing'),
        unavailable: t('unavailable'),
        unmapped: t('unmapped'),
      }),
    );
  };
  if (query.isError || changed) return <LoadFailed onRetry={() => void query.refetch()} />;
  if (query.isPending) return <p className="p-6 text-sm text-muted-foreground">{c('loading')}</p>;
  return (
    <SectionPageView
      wide
      title={t('title')}
      description={t('description')}
      actions={
        <div className="flex flex-wrap gap-2">
          {initial && (
            <Button size="sm" variant="outline" onClick={() => setConfiguring(true)}>
              <Settings2 />
              {t('configure')}
            </Button>
          )}
          {active.length > 0 && (
            <Button
              size="sm"
              disabled={!rows.length || query.hasNextPage || query.isFetching}
              onClick={exportRows}
            >
              <Download />
              {t('export')}
            </Button>
          )}
        </div>
      }
    >
      {!active.length && (
        <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          {t('inactive')} {initial ? t('setup') : t('denied')}
        </p>
      )}
      {active.length > 0 && (
        <>
          <MatrixFilters
            projects={active}
            filters={filters}
            onChange={(next) => {
              paging.reset();
              setFilters(next);
            }}
          />
          {query.hasNextPage && (
            <div className="mb-4 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
              {t('partial')}
              <Button
                variant="outline"
                size="sm"
                disabled={query.isFetching}
                onClick={() => void query.fetchNextPage()}
              >
                {t('load')}
              </Button>
            </div>
          )}
          {rows.length > 0 ? (
            <>
              <MatrixTable
                rows={paging.slice(rows)}
                edit={({ issue, project }, role) =>
                  setEdit({ issueId: issue.id, role, fieldId: project.config[role] })
                }
              />
              <ListPager paging={paging} total={rows.length} />
            </>
          ) : (
            <p className="p-8 text-center text-muted-foreground">{t('empty')}</p>
          )}
        </>
      )}
      {configuring && initial && (
        <MatrixSettings
          projects={configurable}
          initial={initial}
          workspaceId={workspaceId}
          close={() => setConfiguring(false)}
        />
      )}
      {edit && editing && (
        <MatrixAssignment
          row={editing}
          role={edit.role}
          workspaceId={workspaceId}
          close={() => setEdit(null)}
        />
      )}
    </SectionPageView>
  );
}
