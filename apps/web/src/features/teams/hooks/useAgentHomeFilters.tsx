'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type {
  AgentProviderOption,
  AgentTriggerKind,
  AiAgent,
  WorkspaceAgentFilter,
} from '@/lib/api/endpoints/agents';
import type { FilterSection } from '@/components/common/filters/FilterMenu';
import HomeScopeMenu from '@/components/common/home-scope/HomeScopeMenu';
import type { HomeScopeState } from '@/hooks/useHomeScope';
import type { Paging } from '@/hooks/usePaging';
import { useSearchTerm } from '@/hooks/useSearchTerm';
import { homeScopeKey } from '@/utils/homeScope';
import { pickedHomeScopeOptions } from '@/utils/homeScopeOptions';

type Ticked = Omit<WorkspaceAgentFilter, 'search'>;

const KINDS: AiAgent['kind'][] = ['internal', 'external'];

const NONE: Ticked = { kinds: [], triggers: [], providers: [], newProjects: [] };

const KEYS: Record<string, keyof Ticked> = {
  kind: 'kinds',
  trigger: 'triggers',
  provider: 'providers',
  newProjects: 'newProjects',
};

// The search and the filters of the agents under Home, run by the server: text in the name, the
// handle or the model, then the kind, the trigger, the model provider of `providers`, whether
// the team adds them to its new projects, and the teams and projects its `scope` picks. Each
// change goes back to the first page.
export function useAgentHomeFilters(
  providers: AgentProviderOption[] | undefined,
  paging: Paging,
  scope: HomeScopeState,
) {
  const t = useTranslations('teams.agents');
  const { search, setSearch, term } = useSearchTerm();
  const [ticked, setTicked] = useState<Ticked>(NONE);

  const triggers: [AgentTriggerKind, string][] = [
    ['mention', t('triggerMention')],
    ['delegation', t('triggerDelegation')],
    ['field', t('triggerField')],
  ];
  const sections: FilterSection[] = [
    {
      key: 'kind',
      label: t('kind'),
      options: KINDS.map((kind) => ({ value: kind, label: t(`kindLabel.${kind}`) })),
      selected: ticked.kinds,
    },
    {
      key: 'trigger',
      label: t('columns.triggers'),
      options: triggers.map(([value, label]) => ({ value, label })),
      selected: ticked.triggers,
    },
    {
      key: 'provider',
      label: t('provider'),
      options: (providers ?? []).map((one) => ({ value: one.key, label: one.label })),
      selected: ticked.providers,
    },
    {
      key: 'newProjects',
      label: t('projectDefaultsColumn'),
      options: [
        { value: 'on', label: t('joinsNewProjects') },
        { value: 'off', label: t('skipsNewProjects') },
      ],
      selected: ticked.newProjects,
    },
  ];
  const scoped = pickedHomeScopeOptions(scope.options, scope.scope);
  if (scope.loaded) {
    const picked = scoped.map((option) => ({
      value: homeScopeKey(option.kind, option.id),
      label: option.label,
    }));
    sections.push({
      key: 'space',
      label: t('projects'),
      options: picked,
      selected: picked.map((option) => option.value),
      picker: (
        <HomeScopeMenu
          options={scope.options}
          scope={scope.scope}
          onToggle={(kind, id) => {
            scope.toggle(kind, id);
            paging.reset();
          }}
          onClear={() => {
            scope.clear();
            paging.reset();
          }}
        />
      ),
    });
  }

  const onFilterChange = (key: string, selected: string[]) => {
    // The scope's picker changes it itself; its chip only clears it.
    if (key === 'space') scope.clear();
    else setTicked((prev) => ({ ...prev, [KEYS[key]]: selected }));
    paging.reset();
  };
  const onSearch = (next: string) => {
    setSearch(next);
    paging.reset();
  };
  const clear = () => {
    setSearch('');
    setTicked(NONE);
    scope.clear();
    paging.reset();
  };

  return {
    search,
    onSearch,
    filter: { search: term, ...ticked },
    sections,
    onFilterChange,
    filtered:
      scoped.length > 0 || term !== undefined || Object.values(ticked).some((one) => one.length),
    clear,
  };
}
