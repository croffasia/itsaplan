import { useState } from 'react';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { FilterSet } from '@/utils/filters';
import { buildGroups, groupIssues } from '@/utils/project';
import type { ViewSettings } from '@/utils/viewSettings';
import { useGroupLabels } from '@/hooks/useGroupLabels';
import { toggleSubgroup } from '../utils/subgroupFold';

interface CollapseState {
  scope: string;
  groups: Set<string>;
}

// The timeline groups the person collapsed. "Collapse all" in Display starts every shown group
// collapsed. A change of board, view or grouping starts over. Kept by the board rather than the
// timeline, so a switch to another layout and back keeps it.
export function useTimelineCollapse(
  project: ProjectDetail,
  filters: FilterSet,
  settings: ViewSettings,
  viewId: number | null,
) {
  const groupLabels = useGroupLabels();
  const [state, setState] = useState<CollapseState>({ scope: '', groups: new Set() });
  const scope = [
    project.project.id,
    project.project.key,
    viewId ?? 'all',
    settings.group,
    settings.subgroup,
    settings.showEmptyGroups,
    settings.timelineCollapseAll,
  ].join(':');

  const initial = () => {
    if (!settings.timelineCollapseAll) return new Set<string>();
    const groups = buildGroups(project, settings.group, groupLabels, filters);
    const issuesByGroup = groupIssues(groups, project.issues, settings.group);
    return new Set(
      groups
        .filter((g) => settings.showEmptyGroups || (issuesByGroup.get(g.key)?.length ?? 0) > 0)
        .map((g) => g.key),
    );
  };

  const update = (change: (groups: Set<string>) => void) =>
    setState((current) => {
      const groups = new Set(current.scope === scope ? current.groups : initial());
      change(groups);
      return { scope, groups };
    });

  return {
    collapsed: state.scope === scope ? state.groups : initial(),
    toggle: (groupKey: string) =>
      update((groups) => (groups.has(groupKey) ? groups.delete(groupKey) : groups.add(groupKey))),
    toggleSubgroup: (key: string, count: number) =>
      update((groups) => toggleSubgroup(groups, key, count)),
  };
}
