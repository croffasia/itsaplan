import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { FilterSection } from '@/components/common/filters/FilterMenu';
import HomeScopeMenu from '@/components/common/home-scope/HomeScopeMenu';
import { useShell } from '@/context/shellContext';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import type { HomeScopeState } from '@/hooks/useHomeScope';
import { usePaging } from '@/hooks/usePaging';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import type {
  NoteBoardListItem,
  NoteBoardListSort,
  NoteBoardVisibility,
} from '@/lib/api/endpoints/noteBoards';
import type { Project } from '@/lib/api/endpoints/projects';
import { useProjectsQuery } from '@/services/projects.service';
import { homeScopeKey } from '@/utils/homeScope';
import { pickedHomeScopeOptions } from '@/utils/homeScopeOptions';
import {
  useNoteBoardCreatorOptions,
  useProjectsNoteBoardsQuery,
} from '../services/noteBoards.service';

export interface ListedNoteBoard {
  board: NoteBoardListItem;
  project: Project;
}

const VISIBILITIES: NoteBoardVisibility[] = ['public', 'restricted', 'private'];

// The Notes list of the current workspace's Home, narrowed by its teams and projects `scope`, or
// without one of the project the Shell has open, archived or not: the projects list holds only
// active ones. The server searches, filters, orders and pages it. "Created by" offers everyone
// with a board in any of the list's projects, so a person picked stays named when another scope
// leaves out their boards.
export function useNotesList(scope?: HomeScopeState) {
  const t = useTranslations('notes');
  const ws = useWorkspaceSlug();
  const projectsQuery = useProjectsQuery(scope !== undefined);
  const open = useShell().project?.project;
  const projects = useMemo(() => {
    if (!scope) return open?.notesEnabled ? [open] : [];
    return (projectsQuery.data ?? [])
      .filter((p) => p.workspaceSlug === ws && p.notesEnabled && !p.archivedAt)
      .sort((a, b) => a.teamName.localeCompare(b.teamName) || a.name.localeCompare(b.name));
  }, [scope, open, projectsQuery.data, ws]);
  const projectIds = useMemo(() => projects.map((p) => p.id), [projects]);
  const scopeIds = scope?.projectIds;
  const ids = useMemo(() => {
    if (!scope) return projectIds;
    const inScope = new Set(scopeIds ?? []);
    return projectIds.filter((id) => inScope.has(id));
  }, [projectIds, scope, scopeIds]);
  const ready = scope ? projectsQuery.isSuccess && scope.loaded : open !== undefined;

  const paging = usePaging();
  const [search, setSearch] = useState('');
  const [visibility, setVisibility] = useState<string[]>([]);
  const [createdBy, setCreatedBy] = useState<string[]>([]);
  const [sort, setSort] = useState<NoteBoardListSort>('updated');
  const [dir, setDir] = useState<'asc' | 'desc'>('desc');
  const searched = useDebouncedValue(search.trim(), 300);
  const { reset } = paging;
  const scopeKey = ids.join(',');
  // Another search or scope lists other boards, so the list goes back to its first page.
  useEffect(() => reset(), [searched, scopeKey, reset]);

  const query = useProjectsNoteBoardsQuery(
    ids,
    paging.params,
    { search: searched, visibility, createdBy, sort, dir },
    ready,
  );
  const creators = useNoteBoardCreatorOptions(projectIds, ready);
  // A scope with no project lists nothing, not the page kept from the scope before it.
  const page = ids.length > 0 ? query.data : undefined;
  const rows = useMemo(() => {
    const byId = new Map(projects.map((project) => [project.id, project]));
    return (page?.items ?? []).flatMap((board) => {
      const project = byId.get(board.projectId);
      return project ? [{ board, project }] : [];
    });
  }, [page, projects]);

  const scopeFilter = scope && scopeSection(scope, t('columns.project'));
  const sections: FilterSection[] = [
    ...(scopeFilter ? [scopeFilter] : []),
    {
      key: 'access',
      label: t('columns.access'),
      options: VISIBILITIES.map((value) => ({ value, label: t(`visibility.${value}`) })),
      selected: visibility,
    },
    {
      key: 'createdBy',
      label: t('columns.createdBy'),
      options: (creators.data ?? []).map((person) => ({
        value: person.id,
        label: person.name,
        avatar: person,
      })),
      selected: createdBy,
    },
  ];

  return {
    projects,
    ready,
    rows,
    total: page?.total ?? 0,
    // The page is the one before, kept until the boards asked for arrive.
    isPlaceholderData: page !== undefined && query.isPlaceholderData,
    loading: !ready || (query.isPending && query.fetchStatus !== 'idle'),
    failed: (scope !== undefined && projectsQuery.isLoadingError) || query.isLoadingError,
    filtered: Boolean(searched || visibility.length || createdBy.length),
    narrowed: Boolean(scopeFilter?.selected.length),
    search,
    setSearch,
    sections,
    onFilterChange: (key: string, selected: string[]) => {
      // The scope's picker changes it itself; its chip only clears it.
      if (key === 'scope') scope?.clear();
      else if (key === 'access') setVisibility(selected);
      else setCreatedBy(selected);
      reset();
    },
    clear: () => {
      setSearch('');
      setVisibility([]);
      setCreatedBy([]);
      reset();
    },
    sort,
    dir,
    onSort: (key: NoteBoardListSort) => {
      if (key === sort) setDir((d) => (d === 'asc' ? 'desc' : 'asc'));
      else {
        setSort(key);
        setDir(key === 'updated' ? 'desc' : 'asc');
      }
      reset();
    },
    paging,
  };
}

function scopeSection(scope: HomeScopeState, label: string): FilterSection {
  const picked = pickedHomeScopeOptions(scope.options, scope.scope).map((option) => ({
    value: homeScopeKey(option.kind, option.id),
    label: option.label,
  }));
  return {
    key: 'scope',
    label,
    options: picked,
    selected: picked.map((option) => option.value),
    picker: (
      <HomeScopeMenu
        options={scope.options}
        scope={scope.scope}
        onToggle={scope.toggle}
        onClear={scope.clear}
      />
    ),
  };
}
