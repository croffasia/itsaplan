import { useState, type ComponentProps, type ReactNode } from 'react';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ResourcePermissions } from '@/lib/api/endpoints/roles';
import type { AgentSkill } from '@/lib/api/endpoints/agentSkills';
import { useSkillsPageQuery, useDeleteSkill } from '@/services/agentSkills.service';
import FilterChips from '@/components/common/filters/FilterChips';
import FilterMenu, { type FilterSection } from '@/components/common/filters/FilterMenu';
import LoadFailed from '@/components/common/page/LoadFailed';
import PageCreateButton from '@/components/common/page/PageCreateButton';
import PageToolbar from '@/components/common/page/PageToolbar';
import SectionPageView from '@/components/common/page/SectionPageView';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import ListPager from '@/components/common/ListPager';
import { Button } from '@/components/ui/button';
import { usePaging } from '@/hooks/usePaging';
import { useSearchTerm } from '@/hooks/useSearchTerm';
import { SkillEditDialog } from './SkillEditDialog';
import { SkillRow } from './SkillRow';
import { SkillTable } from './SkillTable';
import TeamAgentSkillsEmpty from './TeamAgentSkillsEmpty';

const SOURCES: AgentSkill['source'][] = ['github', 'upload', 'inline'];

// The team's skill library as a table: reusable instructions the internal agents of
// its projects load on demand. A skill is a SKILL.md plus optional reference files;
// it can be written inline, uploaded, or imported from GitHub. Editing opens a separate
// dialog that also manages the reference files.
export default function TeamAgentSkills({
  header,
  teamId,
  teamName,
  permissions,
  hasSkills,
  onCreate,
}: {
  header: Pick<ComponentProps<typeof SectionPageView>, 'title' | 'description' | 'wide'>;
  teamId: number;
  teamName: string;
  permissions: ResourcePermissions;
  hasSkills: boolean;
  // Opens the dialog that creates a skill, for whoever may.
  onCreate?: () => void;
}) {
  const t = useTranslations('teams.skills');
  const [editing, setEditing] = useState<AgentSkill | null>(null);
  const [deleting, setDeleting] = useState<AgentSkill | null>(null);
  const paging = usePaging();
  const { search, setSearch, term } = useSearchTerm();
  const [sourceFilter, setSourceFilter] = useState<AgentSkill['source'][]>([]);

  const skillsQuery = useSkillsPageQuery(teamId, {
    search: term,
    sources: sourceFilter.length > 0 ? sourceFilter : undefined,
    ...paging.params,
  });
  const skills = skillsQuery.data?.items ?? [];
  const total = skillsQuery.data?.total ?? 0;
  const deleteSkill = useDeleteSkill(teamId);

  function onSearchChange(next: string) {
    setSearch(next);
    paging.reset();
  }

  function onSourceFilterChange(_key: string, next: string[]) {
    setSourceFilter(SOURCES.filter((source) => next.includes(source)));
    paging.reset();
  }

  const unfiltered = term === undefined && sourceFilter.length === 0;
  const blank = unfiltered && total === 0 && !skillsQuery.isPlaceholderData;
  const listed = !skillsQuery.isPending && !skillsQuery.isLoadingError && !blank;
  const filters: FilterSection[] = [
    {
      key: 'source',
      label: t('sourceFilter'),
      options: SOURCES.map((source) => ({ value: source, label: t(`source.${source}`) })),
      selected: sourceFilter,
    },
  ];
  let list: ReactNode;
  if (skillsQuery.isPending) {
    list = <ListSkeleton rows={3} rowClassName="h-12" />;
  } else if (skillsQuery.isLoadingError) {
    list = <LoadFailed onRetry={() => void skillsQuery.refetch()} />;
  } else if (blank) {
    list = (
      <TeamAgentSkillsEmpty>
        {onCreate && (
          <Button size="sm" className="h-8 gap-1.5" onClick={onCreate}>
            <Plus className="size-3.5" />
            {t('newSkill')}
          </Button>
        )}
      </TeamAgentSkillsEmpty>
    );
  } else {
    list = (
      <div className="space-y-4">
        <FilterChips sections={filters} onChange={onSourceFilterChange} />
        {total === 0 && unfiltered && <ListSkeleton rows={3} rowClassName="h-12" />}
        {total === 0 && !unfiltered && (
          <p className="text-sm text-muted-foreground">
            {term !== undefined ? t('noMatches', { query: term }) : t('noSourceMatches')}
          </p>
        )}
        {total > 0 && (
          <>
            <SkillTable>
              {skills.map((skill) => (
                <SkillRow
                  key={skill.id}
                  skill={skill}
                  canEdit={permissions.edit}
                  canDelete={permissions.delete}
                  onEdit={() => setEditing(skill)}
                  onDelete={() => setDeleting(skill)}
                />
              ))}
            </SkillTable>
            <ListPager paging={paging} total={total} />
          </>
        )}
      </div>
    );
  }

  return (
    <SectionPageView
      {...header}
      toolbar={
        <PageToolbar
          search={
            listed && {
              value: search,
              onChange: onSearchChange,
              placeholder: t('searchPlaceholder'),
            }
          }
          create={
            onCreate && hasSkills && <PageCreateButton label={t('newSkill')} onClick={onCreate} />
          }
        >
          {listed && <FilterMenu sections={filters} onChange={onSourceFilterChange} />}
        </PageToolbar>
      }
    >
      {list}

      {editing && (
        <SkillEditDialog
          teamId={teamId}
          teamName={teamName}
          skill={editing}
          canEdit={permissions.edit}
          onClose={() => setEditing(null)}
        />
      )}

      {deleting && (
        <ConfirmDialog
          title={t('deleteTitle')}
          confirmLabel={t('delete')}
          onConfirm={async () => {
            await deleteSkill.mutateAsync(deleting.id);
            setDeleting(null);
          }}
          onClose={() => setDeleting(null)}
        >
          <div className="text-sm text-muted-foreground">
            {t('deleteMessage', { name: deleting.name })}
          </div>
        </ConfirmDialog>
      )}
    </SectionPageView>
  );
}
