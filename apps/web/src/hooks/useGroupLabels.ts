'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import type { GroupLabels } from '@/utils/project';
import { usePriorityLabel } from '@/hooks/usePriorityLabel';
import { byKey } from '@/utils/messageKey';
import { useSourceMarks } from '@/hooks/useSourceMark';

// The names buildGroups needs beyond the project's own entities: the "No …" group
// of each nullable grouping field, and the priority values.
export function useGroupLabels(): GroupLabels {
  const t = useTranslations('workItems.groups');
  const priority = usePriorityLabel();
  const stateType = useTranslations('display.stateTypes');
  const sourceMark = useSourceMarks();
  return useMemo(
    () => ({
      noAssignee: t('noAssignee'),
      noDelegate: t('noDelegate'),
      noPriority: t('noPriority'),
      noType: t('noType'),
      noInitiative: t('noInitiative'),
      noCycle: t('noCycle'),
      noSource: t('noSource'),
      noMember: t('noMember'),
      priority,
      source: (value) => sourceMark(value).label,
      stateType: byKey(stateType),
    }),
    [t, priority, stateType, sourceMark],
  );
}
