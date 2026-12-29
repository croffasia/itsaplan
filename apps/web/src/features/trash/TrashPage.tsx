'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { usePaging } from '@/hooks/usePaging';
import { usePermissions } from '@/hooks/usePermissions';
import type { TrashItem } from '@/lib/api/endpoints/trash';
import { qk } from '@/services/queryKeys';
import { revScope } from '@/utils/revScopes';
import ListPager from '@/components/common/ListPager';
import SectionPageView from '@/components/common/page/SectionPageView';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import TrashDeleteDialog from './components/TrashDeleteDialog';
import TrashEmpty from './components/TrashEmpty';
import TrashFilterTabs, { type TrashFilter } from './components/TrashFilterTabs';
import TrashTable from './components/TrashTable';
import { useTrashQuery } from './services/trash.service';

export default function TrashPage() {
  const t = useTranslations('trash');
  const tCommon = useTranslations('common');
  const tNav = useTranslations('nav');
  const { project } = useShell();
  const { can } = usePermissions();
  const paging = usePaging(25);
  const [filter, setFilter] = useState<TrashFilter>('all');
  const [deleting, setDeleting] = useState<TrashItem | null>(null);

  const projectRef = project?.project.ref ?? '';
  const canRead = can('work_items', 'read');
  const kind = filter === 'all' ? undefined : filter;
  const { data, isError } = useTrashQuery(canRead ? projectRef : '', paging.params, kind);
  useLiveRefresh({
    scope: project ? revScope.trash(project.project.id) : null,
    targets: [qk.projectTrash(projectRef)],
    enabled: canRead,
  });

  if (!project) return null;

  function handleFilterChange(next: TrashFilter) {
    setFilter(next);
    paging.reset();
  }

  function renderBody() {
    if (!canRead) {
      return <p className="text-sm text-muted-foreground">{t('noAccess')}</p>;
    }
    if (isError && !data) {
      return <p className="text-sm text-muted-foreground">{tCommon('genericError')}</p>;
    }
    if (!data) return <ListSkeleton rowClassName="h-12" />;
    if (data.items.length === 0) return <TrashEmpty filter={filter} />;
    return (
      <div className="flex flex-col gap-4">
        <TrashTable projectKey={projectRef} items={data.items} onDelete={setDeleting} />
        <ListPager paging={paging} total={data.total} />
      </div>
    );
  }

  return (
    <SectionPageView
      title={tNav('trash')}
      description={t('description')}
      wide
      actions={canRead && <TrashFilterTabs value={filter} onChange={handleFilterChange} />}
    >
      {renderBody()}
      {deleting && (
        <TrashDeleteDialog
          projectKey={projectRef}
          item={deleting}
          onClose={() => setDeleting(null)}
        />
      )}
    </SectionPageView>
  );
}
