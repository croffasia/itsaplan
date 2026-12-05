import { useTranslations } from 'next-intl';
import type { CycleReportSectionProps } from '@/utils/cycleReportSections';
import { formatShortDate } from '@/utils/dates';
import CycleReportHeading from '@/components/common/cycle-report/CycleReportHeading';
import CycleReportIssueRow from './CycleReportIssueRow';

// The issues planned into the cycle after its first day, with the day each came in.
export default function CycleAddedIssues({ report }: CycleReportSectionProps) {
  const t = useTranslations('cycles.report');
  if (report.addedIssues.length === 0) return null;

  return (
    <section>
      <CycleReportHeading>{t('added')}</CycleReportHeading>
      {report.addedIssues.map((issue) => (
        <CycleReportIssueRow
          key={issue.id}
          issue={issue}
          detail={formatShortDate(issue.enteredAt)}
        />
      ))}
    </section>
  );
}
