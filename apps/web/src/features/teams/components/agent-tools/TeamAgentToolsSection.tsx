'use client';

import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { useToolSources } from '@/cloud';
import type { ConfiguredTool } from '@/lib/api/endpoints/agentTools';
import { useTeamQuery } from '@/services/teams.service';
import { useIntegrationCatalogQuery } from '@/services/integrations.service';
import { useConfiguredToolsPageQuery } from '@/services/customTools.service';
import FilterChips from '@/components/common/filters/FilterChips';
import FilterMenu, { type FilterSection } from '@/components/common/filters/FilterMenu';
import PageCreateButton from '@/components/common/page/PageCreateButton';
import PageToolbar from '@/components/common/page/PageToolbar';
import SectionPageView from '@/components/common/page/SectionPageView';
import LoadFailed from '@/components/common/page/LoadFailed';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import ListPager from '@/components/common/ListPager';
import { usePaging } from '@/hooks/usePaging';
import { useSearchTerm } from '@/hooks/useSearchTerm';
import { ToolConfigDialog } from './ToolConfigDialog';
import ToolAddActions from './ToolAddActions';
import TeamAgentTools from './TeamAgentTools';
import TeamAgentToolsEmpty from './TeamAgentToolsEmpty';

// The configured tools of a team: external integrations the agents of its projects can
// call, each bound to one of the team's credentials, and the tools the team defines
// itself, each opened in its source's panel.
export default function TeamAgentToolsSection({ teamId }: { teamId: number }) {
  const t = useTranslations('teams');
  const { data: team } = useTeamQuery(teamId);
  const permissions = team?.permissions.agent_tools;
  // The catalog names the tools and their integrations, so it is fetched for anyone
  // who may read the list or add a tool.
  const canSee = !!permissions && (permissions.read || permissions.create);
  const catalog = useIntegrationCatalogQuery(canSee ? teamId : null).data ?? [];
  const [creating, setCreating] = useState(false);
  const sources = useToolSources();
  // The source panel open, on a tool of that source or on a new one.
  const [editing, setEditing] = useState<{ source: string; tool: ConfiguredTool | null } | null>(
    null,
  );
  const editor = sources.find((s) => s.kind === 'source' && s.key === editing?.source);
  const paging = usePaging();
  const { search, setSearch, term } = useSearchTerm();
  const [groupFilter, setGroupFilter] = useState<string[]>([]);
  const groups = [
    ...sources.map((source) => ({ value: source.key, label: t('tools.ownTools') })),
    ...catalog
      .filter((integration) => integration.tools.length > 0 || integration.key === 'mcp_server')
      .map((integration) => ({ value: integration.key, label: integration.label })),
  ];
  const toolsQuery = useConfiguredToolsPageQuery(permissions?.read ? teamId : null, {
    search: term,
    groups: groupFilter.length > 0 ? groupFilter : undefined,
    ...paging.params,
  });
  const total = toolsQuery.data?.total ?? 0;

  const unfiltered = term === undefined && groupFilter.length === 0;
  const blank = unfiltered && toolsQuery.data?.total === 0 && !toolsQuery.isPlaceholderData;
  const add = {
    sources,
    onCreate: (source: string) => setEditing({ source, tool: null }),
    onAdd: () => setCreating(true),
  };

  function onSearchChange(next: string) {
    setSearch(next);
    paging.reset();
  }

  function onGroupFilterChange(_key: string, next: string[]) {
    setGroupFilter(next);
    paging.reset();
  }

  const listed =
    !!permissions?.read && !toolsQuery.isLoading && !toolsQuery.isLoadingError && !blank;
  const canAdd = permissions?.create && !blank && !toolsQuery.isLoading;
  const filters: FilterSection[] = [
    { key: 'group', label: t('tools.group'), options: groups, selected: groupFilter },
  ];

  let content: ReactNode;
  if (!permissions || toolsQuery.isLoading) {
    content = <ListSkeleton rows={3} rowClassName="h-12" />;
  } else if (!permissions.read) {
    content = <p className="text-sm text-muted-foreground">{t('tools.noAccess')}</p>;
  } else if (toolsQuery.isLoadingError) {
    content = <LoadFailed onRetry={() => void toolsQuery.refetch()} />;
  } else if (blank) {
    content = (
      <TeamAgentToolsEmpty>{permissions.create && <ToolAddActions {...add} />}</TeamAgentToolsEmpty>
    );
  } else {
    content = (
      <div className="space-y-4">
        <FilterChips sections={filters} onChange={onGroupFilterChange} />

        {unfiltered && total === 0 ? (
          <ListSkeleton rows={3} rowClassName="h-12" />
        ) : (
          <TeamAgentTools
            teamId={teamId}
            catalog={catalog}
            tools={toolsQuery.data?.items ?? []}
            canEdit={permissions.edit}
            canDelete={permissions.delete}
            searchTerm={term}
            sources={sources}
            onOpen={(tool) => tool.source && setEditing({ source: tool.source, tool })}
          />
        )}
        {total > 0 && <ListPager paging={paging} total={total} />}
      </div>
    );
  }

  return (
    <SectionPageView
      title={t('sections.agentTools.title')}
      description={t('sections.agentTools.description')}
      docs="tools"
      wide
      toolbar={
        <PageToolbar
          search={
            listed && { value: search, onChange: onSearchChange, placeholder: t('tools.search') }
          }
          create={canAdd && <PageCreateButton label={t('tools.add')} onClick={add.onAdd} />}
        >
          {listed && <FilterMenu sections={filters} onChange={onGroupFilterChange} />}
          {canAdd &&
            sources.map((source) => (
              <source.CreateButton key={source.key} onCreate={() => add.onCreate(source.key)} />
            ))}
        </PageToolbar>
      }
    >
      {content}

      {editing && editor?.kind === 'source' && (
        <editor.Editor teamId={teamId} tool={editing.tool} onClose={() => setEditing(null)} />
      )}

      {creating && team && (
        <ToolConfigDialog
          teamId={teamId}
          canAddCredential={team.permissions.integrations.create}
          canRefreshMcp={team.permissions.integrations.edit}
          catalog={catalog}
          onClose={() => setCreating(false)}
        />
      )}
    </SectionPageView>
  );
}
