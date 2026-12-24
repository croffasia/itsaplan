import type { InitiativeScope } from '@/lib/api/endpoints/initiatives';
import { STATUS_ORDER } from '@/utils/initiativeMeta';
import { useInitiativeGroupsQuery } from '@/services/initiatives.service';

// Whether the scope holds no initiative at all. Asked for every status, since the list leaves out
// the closed ones until its filter names them.
export function useInitiativesEmpty(scope: InitiativeScope | null) {
  const { data, isPending, isPlaceholderData } = useInitiativeGroupsQuery(
    scope,
    'none',
    { statuses: STATUS_ORDER },
    1,
  );
  return {
    isPending,
    empty: !!data && !isPlaceholderData && data.every((group) => group.total === 0),
  };
}
