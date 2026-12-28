import { useFormatter, useTranslations } from 'next-intl';
import CycleStatRow from '@/components/common/cycle-report/CycleStatRow';
import { formatDays } from '@/utils/cycleReport';

// The key figures widget with sample figures.
export default function WidgetMockFigures() {
  const t = useTranslations('dashboards.mocks');
  const format = useFormatter();
  return (
    <CycleStatRow
      inset="px-4"
      small
      stats={[
        {
          key: 'done',
          label: t('figures.done'),
          value: format.number(42),
          note: t('before', { value: format.number(36) }),
        },
        {
          key: 'cycleTime',
          label: t('figures.cycleTime'),
          value: formatDays(3.5),
          note: t('change', { change: `−${formatDays(1.2)}` }),
        },
        { key: 'inProgress', label: t('figures.inProgress'), value: format.number(12) },
        { key: 'open', label: t('figures.open'), value: format.number(57) },
        { key: 'stuck', label: t('figures.stuck'), value: format.number(3), warn: true },
        { key: 'overdue', label: t('figures.overdue'), value: format.number(2), warn: true },
      ]}
    />
  );
}
