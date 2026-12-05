import { useTranslations } from 'next-intl';
import type { CycleReportSectionProps } from '@/utils/cycleReportSections';
import StateIcon from '@/components/common/StateIcon';
import CycleReportHeading from '@/components/common/cycle-report/CycleReportHeading';
import CycleReportIssueRow from './CycleReportIssueRow';
import { movedToName } from '../../utils/cycleReport';

// A finished cycle's unfinished issues that went on to another cycle. When they all
// went to one, it names it and each row gives the column the issue was in at the end;
// otherwise each row names its cycle.
export default function CycleMovedIssues({ project, cycle, report }: CycleReportSectionProps) {
  const t = useTranslations('cycles.report');
  if (cycle.status !== 'completed' || report.movedIssues.length === 0) return null;
  const movedTo = movedToName(report);
  const columns = new Map(project.columns.map((column) => [column.id, column]));

  const columnOf = (columnId: number | null) => {
    const column = columnId == null ? undefined : columns.get(columnId);
    return (
      column && (
        <>
          <StateIcon stateType={column.stateType} color={column.color} />
          {column.name}
        </>
      )
    );
  };

  return (
    <section>
      <CycleReportHeading>
        {movedTo ? t('movedTo', { cycle: movedTo }) : t('movedOn')}
      </CycleReportHeading>
      {report.movedIssues.map((issue) => (
        <CycleReportIssueRow
          key={issue.id}
          issue={issue}
          detail={movedTo ? columnOf(issue.columnId) : issue.toCycle.name}
        />
      ))}
    </section>
  );
}
