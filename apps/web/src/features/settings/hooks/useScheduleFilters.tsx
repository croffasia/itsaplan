'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type {
  AgentScheduleFilter,
  AgentScheduleStatus,
  ScheduleAgentOption,
} from '@/lib/api/endpoints/agentSchedules';
import type { FilterSection } from '@/components/common/filters/FilterMenu';
import HomeScopeMenu from '@/components/common/home-scope/HomeScopeMenu';
import type { HomeScopeState } from '@/hooks/useHomeScope';
import type { Paging } from '@/hooks/usePaging';
import { useSearchTerm } from '@/hooks/useSearchTerm';
import { homeScopeKey } from '@/utils/homeScope';
import { pickedHomeScopeOptions } from '@/utils/homeScopeOptions';
import { useScheduleTypeName } from './useScheduleTypeName';

const STATUSES: AgentScheduleStatus[] = ['active', 'paused'];

// What the filters of a list of schedules offer: the types this instance runs, and the agents its
// schedules have, each while it loads undefined.
export interface ScheduleFacets {
  types: string[] | undefined;
  agents: ScheduleAgentOption[] | undefined;
}

// The search and the filters of a list of schedules: text in the name or the task, then the
// types and the agents of `facets` and their status, and under Home the teams and projects its
// `scope` picks. Each change goes back to the first page.
export function useScheduleFilters(facets: ScheduleFacets, paging: Paging, scope?: HomeScopeState) {
  const t = useTranslations('settings.schedules');
  const typeName = useScheduleTypeName();
  const { search, setSearch, term } = useSearchTerm();
  const [types, setTypes] = useState<string[]>([]);
  const [agentIds, setAgentIds] = useState<number[]>([]);
  const [statuses, setStatuses] = useState<AgentScheduleStatus[]>([]);

  const filter: AgentScheduleFilter = { search: term, types, agentIds, statuses };
  const sections: FilterSection[] = [
    {
      key: 'type',
      label: t('filterType'),
      options: (facets.types ?? []).map((type) => ({ value: type, label: typeName(type) })),
      selected: types,
    },
    {
      key: 'agent',
      label: t('agent'),
      options: (facets.agents ?? []).map((agent) => ({
        value: String(agent.id),
        label: agent.name,
        avatar: agent,
      })),
      selected: agentIds.map(String),
    },
    {
      key: 'status',
      label: t('filterStatus'),
      options: STATUSES.map((status) => ({
        value: status,
        label: t(status === 'active' ? 'statusActive' : 'statusPaused'),
      })),
      selected: statuses,
    },
  ];
  const scoped = scope ? pickedHomeScopeOptions(scope.options, scope.scope) : [];
  if (scope?.loaded) {
    const picked = scoped.map((option) => ({
      value: homeScopeKey(option.kind, option.id),
      label: option.label,
    }));
    sections.push({
      key: 'space',
      label: t('home.project'),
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
    if (key === 'type') setTypes(selected);
    else if (key === 'agent') setAgentIds(selected.map(Number));
    else if (key === 'status') setStatuses(selected as AgentScheduleStatus[]);
    // The scope's picker changes it itself; its chip only clears it.
    else if (key === 'space') scope?.clear();
    paging.reset();
  };
  const onSearch = (next: string) => {
    setSearch(next);
    paging.reset();
  };
  const clear = () => {
    setSearch('');
    setTypes([]);
    setAgentIds([]);
    setStatuses([]);
    scope?.clear();
    paging.reset();
  };

  return {
    search,
    onSearch,
    filter,
    sections,
    onFilterChange,
    filtered:
      scoped.length > 0 ||
      term !== undefined ||
      types.length > 0 ||
      agentIds.length > 0 ||
      statuses.length > 0,
    clear,
  };
}
