import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { Column } from '@/lib/api/endpoints/columns';
import {
  useCycleSettingsQuery,
  usePlannedCyclesQuery,
  type CycleTarget,
  type CyclesSource,
} from '@/services/cycles.service';
import Modal from '@/components/common/overlay/Modal';
import LoadFailed from '@/components/common/page/LoadFailed';
import CycleSettingsForm from './CycleSettingsForm';

export default function CycleSettingsDialog({
  source,
  target,
  columns,
  scope,
  onClose,
}: {
  source: CyclesSource;
  target: CycleTarget;
  columns: Column[];
  scope?: ReactNode;
  onClose: () => void;
}) {
  const t = useTranslations('cycles.settings');
  const common = useTranslations('common');
  const settings = useCycleSettingsQuery(target);
  const cycles = usePlannedCyclesQuery(source);
  const active = cycles.data?.filter(
    (c) =>
      c.status === 'active' &&
      ('teamId' in target ? c.teamId === target.teamId : c.projectId != null),
  );

  return (
    <Modal title={t('title')} scope={scope} onClose={onClose}>
      {settings.isError || cycles.isLoadingError ? (
        <LoadFailed
          onRetry={() => {
            void settings.refetch();
            void cycles.refetch();
          }}
        />
      ) : settings.isFetchedAfterMount && settings.data && active ? (
        <CycleSettingsForm
          target={target}
          columns={columns.filter((c) => c.stateType !== 'completed' && c.stateType !== 'canceled')}
          active={active}
          initial={settings.data}
          onClose={onClose}
        />
      ) : (
        <p className="text-sm text-muted-foreground">{common('loading')}</p>
      )}
    </Modal>
  );
}
