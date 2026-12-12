import { useTranslations } from 'next-intl';
import SearchInput from '@/components/common/SearchInput';
import FilterChips from '@/components/common/filters/FilterChips';
import FilterMenu, { type FilterSection } from '@/components/common/filters/FilterMenu';

export default function NotesListToolbar({
  search,
  onSearch,
  sections,
  onFilterChange,
}: {
  search: string;
  onSearch: (search: string) => void;
  sections: FilterSection[];
  onFilterChange: (key: string, selected: string[]) => void;
}) {
  const t = useTranslations('notes');

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SearchInput
          value={search}
          onChange={onSearch}
          placeholder={t('searchBoards')}
          className="w-60"
        />
        <FilterMenu sections={sections} onChange={onFilterChange} />
      </div>
      <FilterChips sections={sections} onChange={onFilterChange} />
    </>
  );
}
