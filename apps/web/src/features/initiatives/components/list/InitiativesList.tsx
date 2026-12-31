import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { InitiativeScope, InitiativeSort } from '@/lib/api/endpoints/initiatives';
import type { Label } from '@/lib/api/endpoints/labels';
import type { InitiativesView } from '@/utils/paths';
import { Button } from '@/components/ui/button';
import FilterChips from '@/components/common/filters/FilterChips';
import FilterMenu from '@/components/common/filters/FilterMenu';
import { EmptyState } from '@/components/common/page/EmptyState';
import PageCreateButton from '@/components/common/page/PageCreateButton';
import PageToolbar from '@/components/common/page/PageToolbar';
import SectionPageView from '@/components/common/page/SectionPageView';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { useSearchTerm } from '@/hooks/useSearchTerm';
import { useInitiativeGroupsQuery } from '@/services/initiatives.service';
import { useInitiativeFilter } from '../../hooks/useInitiativeFilter';
import { useInitiativesDisplay } from '../../hooks/useInitiativesDisplay';
import { filtersInUse, GROUP_PAGE_SIZE } from '../../utils/initiativeFilter';
import {
  INITIATIVE_COLUMNS,
  INITIATIVE_TIMELINE_FIELDS,
  isGroupCollapsed,
  toggleGroup,
} from '../../utils/initiativesDisplay';
import InitiativesTimeline from '../timeline/InitiativesTimeline';
import InitiativesDisplayMenu from './InitiativesDisplayMenu';
import InitiativesTable from './InitiativesTable';

// The page of the initiatives of a project or of a workspace's Home, as a table or on a timeline.
// Its header holds the title search, the Filter and Display menus and the plus that creates an
// initiative; the chips of the filters in force are under it. The server applies the search and
// the filter, and answers every group in one read. `scope` is null until the page knows what to
// list. `tools` holds a control of the page's own: the teams and projects a list under Home
// shows. `labels`, a project's, feed its Filter menu. `toolbarHidden` keeps the toolbar's place
// while it is unknown whether there is anything to list. `onCreate` is absent for a person who
// may not create initiatives.
export default function InitiativesList({
  title,
  description,
  scope,
  workspaceId,
  home,
  place,
  view,
  onView,
  labels,
  tools,
  toolbarHidden,
  onCreate,
}: {
  title: string;
  description: string;
  scope: InitiativeScope | null;
  workspaceId: number | null;
  home: boolean;
  place: string;
  view: InitiativesView;
  onView: (view: InitiativesView) => void;
  labels?: Label[];
  tools?: ReactNode;
  toolbarHidden: boolean;
  onCreate?: () => void;
}) {
  const t = useTranslations('initiatives');
  const tCommon = useTranslations('common');
  const { filter, sections, setFilter, clear } = useInitiativeFilter({ workspaceId, labels });
  const { search, setSearch, term } = useSearchTerm();
  const { display, ready, change } = useInitiativesDisplay(place);
  const { grouping } = display;
  const listed = { ...filter, search: term, sort: display.sort.field, dir: display.sort.dir };
  const query = useInitiativeGroupsQuery(ready ? scope : null, grouping, listed, GROUP_PAGE_SIZE);
  const groups = (query.data ?? []).filter((group) => display.emptyGroups || group.total > 0);
  const empty = query.isSuccess && groups.every((group) => group.total === 0);
  // Choosing the sorted column again flips its direction; another column sorts ascending.
  const sortBy = (field: InitiativeSort) =>
    change({
      sort: {
        field,
        dir: display.sort.field === field && display.sort.dir === 'asc' ? 'desc' : 'asc',
      },
    });

  const grouped = {
    separate: display.separate && grouping !== 'none',
    isCollapsed: (key: string) => isGroupCollapsed(display, key),
    onToggleGroup: (key: string) => change({ collapsed: toggleGroup(display, key) }),
  };

  let content: ReactNode;
  // The table and the timeline run to the page's edges.
  let bleed = false;
  if (!scope || !ready || query.isPending) {
    content = <ListSkeleton />;
  } else if (empty && (term || filtersInUse(filter))) {
    content = (
      <EmptyState title={t('emptyFilteredTitle')} description={t('emptyFilteredDescription')}>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setSearch('');
            clear();
          }}
        >
          {tCommon('clearFilters')}
        </Button>
      </EmptyState>
    );
  } else if (empty) {
    content = <EmptyState title={t('emptyOpenTitle')} description={t('emptyOpenDescription')} />;
  } else if (view === 'table') {
    bleed = true;
    content = (
      <InitiativesTable
        scope={scope}
        grouping={grouping}
        groups={groups}
        filter={listed}
        columns={INITIATIVE_COLUMNS.filter((column) => display.columns.includes(column))}
        sort={display.sort}
        {...grouped}
        home={home}
        onSort={sortBy}
      />
    );
  } else {
    bleed = true;
    content = (
      <InitiativesTimeline
        scope={scope}
        grouping={grouping}
        groups={groups}
        filter={listed}
        {...grouped}
        home={home}
        fields={INITIATIVE_TIMELINE_FIELDS.filter((field) =>
          display.timelineFields.includes(field),
        )}
        scale={display.scale}
        place={place}
      />
    );
  }

  const toolbar = (
    <PageToolbar
      search={{ value: search, onChange: setSearch, placeholder: t('searchPlaceholder') }}
      create={onCreate && <PageCreateButton label={t('newInitiative')} onClick={onCreate} />}
      hidden={toolbarHidden}
    >
      {tools}
      <FilterMenu sections={sections} onChange={setFilter} />
      <InitiativesDisplayMenu view={view} onView={onView} display={display} onChange={change} />
    </PageToolbar>
  );

  return (
    <SectionPageView title={title} description={description} toolbar={toolbar} wide fill>
      <div className="flex min-h-0 flex-1 flex-col gap-3">
        <FilterChips sections={sections} onChange={setFilter} onClear={clear} />
        {bleed ? (
          <div className="-mx-(--page-x) flex min-h-0 flex-1 flex-col">{content}</div>
        ) : (
          content
        )}
      </div>
    </SectionPageView>
  );
}
