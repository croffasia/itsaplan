'use client';

import { useTranslations } from 'next-intl';
import type { WipRefusal } from '../utils/wipLimit';

// Why a card cannot enter a column: it is at the work-in-progress limit its
// settings enforce. Names the column and the limit, and the project on a board of
// several, so the reader knows what to change without leaving the board.
export function useWipLimitMessage() {
  const t = useTranslations('workItems');
  return ({ column, project, limit }: WipRefusal) =>
    project == null
      ? t('wip.reached', { column, limit })
      : t('wip.reachedIn', { column, project, limit });
}
