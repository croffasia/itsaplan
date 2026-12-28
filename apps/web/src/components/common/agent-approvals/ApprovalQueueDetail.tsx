'use client';

import { useTranslations } from 'next-intl';
import RequestBar from '@/components/common/requests/RequestBar';
import ApprovalDetail from './ApprovalDetail';

export default function ApprovalQueueDetail({
  id,
  onBack,
  onStep,
}: {
  id: number;
  onBack: () => void;
  onStep: (by: 1 | -1) => void;
}) {
  const t = useTranslations('approvals.queue');
  const tCommon = useTranslations('common');
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <RequestBar
        title={t('number', { id })}
        labels={{ back: t('back'), previous: tCommon('previous'), next: tCommon('next') }}
        onBack={onBack}
        onStep={onStep}
      />
      <ApprovalDetail id={id} />
    </div>
  );
}
