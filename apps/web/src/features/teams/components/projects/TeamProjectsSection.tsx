'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useTeam, useTeamProjectsQuery } from '@/services/teams.service';
import PageCreateButton from '@/components/common/page/PageCreateButton';
import PageToolbar from '@/components/common/page/PageToolbar';
import SectionPageView from '@/components/common/page/SectionPageView';
import LoadFailed from '@/components/common/page/LoadFailed';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import ListPager from '@/components/common/ListPager';
import { usePaging } from '@/hooks/usePaging';
import { useSearchTerm } from '@/hooks/useSearchTerm';
import NewProjectModal from '@/components/layout/NewProjectModal';
import TeamProjectPanel from './TeamProjectPanel';
import TeamProjectsEmpty from './TeamProjectsEmpty';
import TeamProjectsTable from './TeamProjectsTable';

// The projects the team owns, one row each, opening in a side panel. Owners and
// managers run them, so only they create one; a plain member only reads them.
export default function TeamProjectsSection({ teamId }: { teamId: number }) {
  const t = useTranslations('teams');
  const team = useTeam(teamId);
  const paging = usePaging();
  const { search, setSearch, term } = useSearchTerm();
  const projectsQuery = useTeamProjectsQuery(teamId, { search: term, ...paging.params });
  const { data, isPlaceholderData, isLoadingError } = projectsQuery;
  const [creating, setCreating] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const canCreate = team != null && team.role !== 'member';
  const projects = data?.items ?? [];
  const total = data?.total ?? 0;
  const selected = projects.find((project) => project.id === selectedId) ?? null;

  // The answer of a search that found nothing stays while the whole list loads again.
  const blank = data?.total === 0 && !isPlaceholderData && term === undefined;
  const listed = data != null && !blank;
  let content = <ListSkeleton rows={4} rowClassName="h-12" />;
  if (data && projects.length > 0) {
    content = <TeamProjectsTable projects={projects} onSelect={setSelectedId} />;
  } else if (data && term !== undefined) {
    content = (
      <p className="text-sm text-muted-foreground">{t('panel.noProjectsMatch', { query: term })}</p>
    );
  }

  function onSearchChange(next: string) {
    setSearch(next);
    paging.reset();
  }

  return (
    <SectionPageView
      title={t('sections.projects.title')}
      description={t('sections.projects.description')}
      docs="projects"
      wide
      toolbar={
        <PageToolbar
          search={
            listed && {
              value: search,
              onChange: onSearchChange,
              placeholder: t('panel.searchProjects'),
            }
          }
          create={
            canCreate &&
            (listed || isLoadingError) && (
              <PageCreateButton label={t('panel.newProject')} onClick={() => setCreating(true)} />
            )
          }
        />
      }
    >
      {blank && team && (
        <TeamProjectsEmpty canCreate={canCreate} onCreate={() => setCreating(true)} />
      )}
      {isLoadingError && <LoadFailed onRetry={() => void projectsQuery.refetch()} />}
      {!blank && !isLoadingError && (
        <div className="space-y-4">
          {content}
          {total > 0 && <ListPager paging={paging} total={total} />}
        </div>
      )}

      {creating && <NewProjectModal teamId={teamId} onClose={() => setCreating(false)} />}

      {selected && team && (
        <TeamProjectPanel
          teamId={teamId}
          teamName={team.name}
          teamImage={team.image}
          teamRole={team.role}
          project={selected}
          onClose={() => setSelectedId(null)}
        />
      )}
    </SectionPageView>
  );
}
