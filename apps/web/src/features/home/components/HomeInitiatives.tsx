import { useTranslations } from 'next-intl';
import { toDateStr } from '@/utils/dates';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { useAwaitingInitiativesQuery } from '../services/home.service';
import { homeInitiativeGroup, weekEndOf } from '../utils/homeDue';
import HomeEmpty from './HomeEmpty';
import HomeInitiativeRow from './HomeInitiativeRow';
import HomeListGroup from './HomeListGroup';

const GROUPS = ['waiting', 'today', 'thisWeek'] as const;

// The initiatives the user owns that need them. Waiting for them: those past their target
// date or off track. Then those due today and this week.
export default function HomeInitiatives() {
  const t = useTranslations('home.forYou');
  const now = new Date();
  const today = toDateStr(now);
  const weekEnd = weekEndOf(now);
  const awaiting = useAwaitingInitiativesQuery(useCurrentWorkspace()?.id, weekEnd);

  if (awaiting.isPending) return <ListSkeleton rows={3} />;
  const groups = GROUPS.map((key) => ({
    key,
    rows: (awaiting.data ?? [])
      .filter((initiative) => homeInitiativeGroup(initiative, today, weekEnd) === key)
      .map((initiative) => (
        <HomeInitiativeRow
          key={initiative.id}
          initiative={initiative}
          today={today}
          weekEnd={weekEnd}
        />
      )),
  })).filter((group) => group.rows.length > 0);

  if (groups.length === 0) return <HomeEmpty text={t('empty')} />;
  return (
    <div className="flex flex-col">
      {groups.map((group) => (
        <HomeListGroup key={group.key} title={t(group.key)} rows={group.rows} />
      ))}
    </div>
  );
}
