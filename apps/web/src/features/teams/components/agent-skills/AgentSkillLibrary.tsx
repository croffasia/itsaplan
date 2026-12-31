import { useState, type ComponentProps, type ReactNode } from 'react';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ResourcePermissions } from '@/lib/api/endpoints/roles';
import type {
  AgentSkill,
  SkillCopy,
  SkillLibrary,
  SkillListItem,
  SkillScope,
} from '@/lib/api/endpoints/agentSkills';
import { useSkillsPageQuery } from '@/services/agentSkills.service';
import FilterChips from '@/components/common/filters/FilterChips';
import FilterMenu, { type FilterSection } from '@/components/common/filters/FilterMenu';
import LoadFailed from '@/components/common/page/LoadFailed';
import PageCreateButton from '@/components/common/page/PageCreateButton';
import PageToolbar from '@/components/common/page/PageToolbar';
import SectionPageView from '@/components/common/page/SectionPageView';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import ListPager from '@/components/common/ListPager';
import { Button } from '@/components/ui/button';
import { usePaging } from '@/hooks/usePaging';
import { useSearchTerm } from '@/hooks/useSearchTerm';
import { SkillDeleteDialog } from './SkillDeleteDialog';
import { SkillEditDialog } from './SkillEditDialog';
import { SkillRow } from './SkillRow';
import { SkillTable } from './SkillTable';
import TeamAgentSkillsEmpty from './TeamAgentSkillsEmpty';
import { useCopyLabels } from './useCopyLabels';

const SOURCES: AgentSkill['source'][] = ['github', 'upload', 'inline'];

const libraryOf = (copy: SkillCopy): SkillLibrary =>
  copy.teamId === null ? { workspaceId: copy.workspaceId! } : { teamId: copy.teamId };

export default function AgentSkillLibrary({
  header,
  library,
  scope,
  tabs,
  permissions,
  hasSkills,
  onCreate,
}: {
  header: Pick<ComponentProps<typeof SectionPageView>, 'title' | 'description' | 'docs' | 'wide'>;
  library: SkillLibrary;
  // Which of the skills a team can use are listed.
  scope?: SkillScope;
  // Given a way back to the first page, which a change of tab needs.
  tabs?: (resetPage: () => void) => ReactNode;
  permissions: Pick<ResourcePermissions, 'edit' | 'delete'>;
  hasSkills?: boolean;
  // Opens the dialog that creates a skill, for whoever may.
  onCreate?: () => void;
}) {
  const t = useTranslations('teams.skills');
  const copyLabels = useCopyLabels('workspaceId' in library);
  const [opened, setOpened] = useState<AgentSkill | null>(null);
  const [deleting, setDeleting] = useState<{ skill: SkillListItem; copy?: SkillCopy } | null>(null);
  const paging = usePaging();
  const { search, setSearch, term } = useSearchTerm();
  const [sourceFilter, setSourceFilter] = useState<AgentSkill['source'][]>([]);

  const skillsQuery = useSkillsPageQuery(library, {
    scope,
    search: term,
    sources: sourceFilter.length > 0 ? sourceFilter : undefined,
    ...paging.params,
  });
  const skills = skillsQuery.data?.items ?? [];
  const total = skillsQuery.data?.total ?? 0;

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
      <TeamAgentSkillsEmpty shared={scope === 'workspace'}>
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
                  copyLabels={copyLabels(skill)}
                  copies={
                    scope !== 'workspace' && skill.copies.length > 0 ? skill.copies : undefined
                  }
                  canEdit={permissions.edit}
                  canDelete={permissions.delete}
                  onOpen={() => setOpened(skill)}
                  onDelete={(copy) => setDeleting({ skill, copy })}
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
            onCreate &&
            (hasSkills ?? listed) && <PageCreateButton label={t('newSkill')} onClick={onCreate} />
          }
        >
          {listed && <FilterMenu sections={filters} onChange={onSourceFilterChange} />}
        </PageToolbar>
      }
    >
      <div className="flex min-h-0 flex-1 flex-col gap-4">
        {tabs?.(paging.reset)}
        {list}
      </div>

      {opened && (
        <SkillEditDialog
          library={library}
          skill={opened}
          canEdit={permissions.edit}
          onClose={() => setOpened(null)}
        />
      )}

      {deleting && (
        <SkillDeleteDialog
          library={deleting.copy ? libraryOf(deleting.copy) : library}
          skill={deleting.skill}
          copy={deleting.copy}
          onClose={() => setDeleting(null)}
        />
      )}
    </SectionPageView>
  );
}
