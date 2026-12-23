import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { FilterSection } from '@/components/common/filters/FilterMenu';
import type { RunnerQueueScope, RunnerQueueState } from '@/lib/api/endpoints/runnerQueue';
import { useSession } from '@/lib/auth-client';
import { useHomeScope } from '@/hooks/useHomeScope';
import {
  useRunInitiatorOptionsQuery,
  useRunProjectOptionsQuery,
} from '@/services/runnerQueue.service';
import { coversProjects, homeScopeKey, isHomeScopeEmpty } from '@/utils/homeScope';
import { pickedHomeScopeOptions } from '@/utils/homeScopeOptions';
import HomeScopeMenu from '@/components/common/home-scope/HomeScopeMenu';

// The run list's filters: by state, by initiator, the reader first, and, in a team's or a
// workspace's list, by project. The caller's own list under Home is narrowed instead by the
// teams and projects of the current workspace picked in it, kept in the browser.
export function useRunnerQueueFilters(scope: RunnerQueueScope) {
  const t = useTranslations('issue.agentRuns');
  const self = useSession().data?.user;
  const [state, setState] = useState<RunnerQueueState>();
  const [initiatorIds, setInitiatorIds] = useState<string[]>([]);
  const [picked, setPicked] = useState<number[]>([]);
  const home = scope.acrossWorkspaces ?? false;
  const space = useHomeScope(home ? (self?.id ?? '') : '', 'runs');
  // Until the scope is read the list waits, so it does not load first for every project.
  const ready = !home || space.loaded;
  const spaceIds = home ? space.projectIds : null;
  const covers = coversProjects(spaceIds);
  const initiators =
    useRunInitiatorOptionsQuery(scope.api, spaceIds ?? undefined, ready && covers).data ?? [];
  const projects = useRunProjectOptionsQuery(scope.api, !home && !!scope.acrossProjects).data ?? [];

  const sections: FilterSection[] = [
    {
      key: 'initiators',
      label: t('facts.initiator'),
      options: [
        ...(self ? [{ value: self.id, label: t('me'), avatar: self }] : []),
        ...initiators
          .filter((person) => person.id !== self?.id)
          .map((person) => ({ value: person.id, label: person.name, avatar: person })),
      ],
      selected: initiatorIds,
    },
  ];
  if (home && space.loaded) {
    const chosen = pickedHomeScopeOptions(space.options, space.scope).map((option) => ({
      value: homeScopeKey(option.kind, option.id),
      label: option.label,
    }));
    sections.push({
      key: 'space',
      label: t('facts.project'),
      options: chosen,
      selected: chosen.map((option) => option.value),
      picker: (
        <HomeScopeMenu
          options={space.options}
          scope={space.scope}
          onToggle={space.toggle}
          onClear={space.clear}
        />
      ),
    });
  } else if (projects.length > 1) {
    sections.push({
      key: 'projects',
      label: t('facts.project'),
      options: projects.map((project) => ({ value: String(project.id), label: project.name })),
      selected: picked.map(String),
    });
  }
  const onChange = (key: string, selected: string[]) => {
    // The scope's picker changes it itself; a chip only clears it.
    if (key === 'space') space.clear();
    else if (key === 'projects') setPicked(selected.map(Number));
    else setInitiatorIds(selected);
  };
  return {
    sections,
    onChange,
    state,
    setState,
    initiatorIds,
    projectIds: spaceIds ?? picked,
    // Whether teams or projects are picked, rather than all of them.
    narrowed: home ? !isHomeScopeEmpty(space.scope) : picked.length > 0,
    // Whether the list may load, and whether the scope it is narrowed to has no project.
    ready,
    covers,
  };
}
