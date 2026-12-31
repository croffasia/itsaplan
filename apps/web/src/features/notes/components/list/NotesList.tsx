'use client';

import { useState } from 'react';
import { PlusIcon } from '@animateicons/react/lucide/plus-icon';
import { XIcon } from '@animateicons/react/lucide/x-icon';
import { useTranslations } from 'next-intl';
import type { Project } from '@/lib/api/endpoints/projects';
import IconActionButton from '@/components/common/IconActionButton';
import ListPager from '@/components/common/ListPager';
import FilterChips from '@/components/common/filters/FilterChips';
import FilterMenu from '@/components/common/filters/FilterMenu';
import PageCreateButton from '@/components/common/page/PageCreateButton';
import PageToolbar from '@/components/common/page/PageToolbar';
import SectionPageView from '@/components/common/page/SectionPageView';
import { EmptyState } from '@/components/common/page/EmptyState';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import type { useNotesList } from '../../hooks/useNotesList';
import NotesEmptyArt from './NotesEmptyArt';
import NotesListTable from './NotesListTable';
import NotesNewBoardDialog from './NotesNewBoardDialog';

// A Notes list, under Home or in a project: the boards in a table, with the search, the filters
// and the action that creates one in the page's header. A board opens on a page of its own.
export default function NotesList({
  home,
  description,
  list,
  creatable,
  initial,
}: {
  home: boolean;
  description: string;
  list: ReturnType<typeof useNotesList>;
  creatable: Project[];
  // The project a new board starts in; none when the user may create no board.
  initial?: Project;
}) {
  const t = useTranslations('notes');
  const tNav = useTranslations('nav');
  const tCommon = useTranslations('common');
  const [creating, setCreating] = useState(false);

  const create = initial && (() => setCreating(true));
  const emptyState = (
    <EmptyState
      art={<NotesEmptyArt />}
      title={t('emptyTitle')}
      description={t('emptyDescription')}
      docs="notes"
    >
      {create && (
        <IconActionButton icon={PlusIcon} size="sm" className="h-8 gap-1.5" onClick={create}>
          {t('newBoard')}
        </IconActionButton>
      )}
    </EmptyState>
  );
  // No board and no filter: the empty state, which carries the action itself.
  const empty = list.total === 0 && !list.filtered && !list.isPlaceholderData;
  // The toolbar stays while the teams and projects filter narrows the list, to change it.
  const listed = !list.loading && !list.failed && (!empty || list.narrowed);

  function renderRows() {
    if (list.total > 0) {
      return (
        <>
          <NotesListTable
            home={home}
            rows={list.rows}
            sort={list.sort}
            dir={list.dir}
            onSort={list.onSort}
          />
          <ListPager paging={list.paging} total={list.total} />
        </>
      );
    }
    if (empty) return emptyState;
    if (!list.filtered) return <ListSkeleton rowClassName="h-12" />;
    return (
      <EmptyState title={t('noMatchesTitle')} description={t('noMatchesDescription')}>
        <IconActionButton
          icon={XIcon}
          variant="ghost"
          size="sm"
          className="h-8 gap-1.5"
          onClick={list.clear}
        >
          {tCommon('clearFilters')}
        </IconActionButton>
      </EmptyState>
    );
  }

  function renderBody() {
    if (list.loading) return <ListSkeleton rowClassName="h-12" />;
    if (list.failed) {
      return <p className="text-sm text-muted-foreground">{tCommon('genericError')}</p>;
    }
    if (!listed) return emptyState;
    return (
      <div className="flex flex-1 flex-col gap-3">
        <FilterChips sections={list.sections} onChange={list.onFilterChange} />
        {renderRows()}
      </div>
    );
  }

  return (
    <SectionPageView
      title={tNav('notes')}
      description={description}
      toolbar={
        listed && (
          <PageToolbar
            search={{
              value: list.search,
              onChange: list.setSearch,
              placeholder: t('searchBoards'),
            }}
            create={create && !empty && <PageCreateButton label={t('newBoard')} onClick={create} />}
          >
            <FilterMenu sections={list.sections} onChange={list.onFilterChange} />
          </PageToolbar>
        )
      }
      wide
    >
      {renderBody()}
      {creating && initial && (
        <NotesNewBoardDialog
          home={home}
          projects={creatable}
          initial={initial}
          onClose={() => setCreating(false)}
        />
      )}
    </SectionPageView>
  );
}
