import SearchInput from '@/components/common/SearchInput';
import FilterChips from './FilterChips';
import FilterMenu, { type FilterSection } from './FilterMenu';

// The search and the filter menu above a list, with the chips of what is filtered under them.
export default function ListToolbar({
  search,
  onSearch,
  placeholder,
  sections,
  onFilterChange,
}: {
  search: string;
  onSearch: (search: string) => void;
  placeholder: string;
  sections: FilterSection[];
  onFilterChange: (key: string, selected: string[]) => void;
}) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SearchInput
          value={search}
          onChange={onSearch}
          placeholder={placeholder}
          className="w-60"
        />
        <FilterMenu sections={sections} onChange={onFilterChange} />
      </div>
      <FilterChips sections={sections} onChange={onFilterChange} />
    </>
  );
}
