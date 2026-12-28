import { useTranslations } from 'next-intl';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import useCyclePerson from '@/hooks/useCyclePerson';
import type { LoadMeasure, PersonLoad } from '../../utils/peopleLoad';
import PeopleLoadRow from './PeopleLoadRow';
import WidgetEmpty from './WidgetEmpty';

// The people of a load, a row each, their bars on one scale: the most anyone holds or
// usually completes.
export default function PeopleLoadList({
  project,
  rows,
  measure,
}: {
  project: ProjectDetail;
  rows: PersonLoad[];
  measure: LoadMeasure;
}) {
  const t = useTranslations('dashboards');
  const person = useCyclePerson(project);
  if (rows.length === 0) return <WidgetEmpty>{t('peopleLoad.empty')}</WidgetEmpty>;
  const peak = Math.max(1, ...rows.map((row) => Math.max(row.held, row.usual ?? 0)));
  const assignees = new Map(project.assignees.map((a) => [a.userId, a]));
  return (
    <div className="flex flex-col">
      {rows.map((row) => (
        <PeopleLoadRow
          key={row.userId ?? ''}
          name={person(row.userId)}
          image={row.userId ? assignees.get(row.userId)?.image : undefined}
          unassigned={row.userId == null}
          load={row}
          peak={peak}
          measure={measure}
        />
      ))}
    </div>
  );
}
