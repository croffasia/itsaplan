import { useMemo, useState, type KeyboardEvent } from 'react';
import { useTranslations } from 'next-intl';
import { matchWords } from '@/utils/filterFields';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandList,
} from '@/components/ui/command';
import { homeScopeKey, type HomeScope, type HomeScopeKind } from '@/utils/homeScope';
import {
  homeScopeAncestors,
  homeScopeTree,
  pickedHomeScopeOptions,
  type HomeScopeOption,
  type HomeScopeOptions,
} from '@/utils/homeScopeOptions';
import HomeScopePicked from './HomeScopePicked';
import HomeScopeRow, { type HomeScopeRowState } from './HomeScopeRow';
import HomeScopeTree from './HomeScopeTree';

const GROUPS = [
  { kind: 'workspaceIds', heading: 'workspaces' },
  { kind: 'teamIds', heading: 'teams' },
  { kind: 'projectIds', heading: 'projects' },
] as const;

// The scope picker: the picked values on top, then the workspaces, teams and projects as a tree
// that opens where something is picked. The search finds values on every level. The arrow keys
// open and close the highlighted value.
export default function HomeScopeMenu({
  options,
  scope,
  onToggle,
  onClear,
}: {
  options: HomeScopeOptions;
  scope: HomeScope;
  onToggle: (kind: HomeScopeKind, id: number) => void;
  onClear: () => void;
}) {
  const t = useTranslations('home.scope');
  const tCommon = useTranslations('common');
  const [query, setQuery] = useState('');
  const [active, setActive] = useState('');
  const picked = pickedHomeScopeOptions(options, scope);
  const pickedKeys = new Set(picked.map((option) => homeScopeKey(option.kind, option.id)));
  const tree = useMemo(() => homeScopeTree(options), [options]);
  const [open, setOpen] = useState(
    () => new Set(picked.flatMap((option) => homeScopeAncestors(option, options.nested))),
  );
  const placeholder = options.nested ? t('searchWorkspaces') : t('search');
  const searching = query.trim() !== '';

  const stateOf = (option: HomeScopeOption): HomeScopeRowState => {
    if (pickedKeys.has(homeScopeKey(option.kind, option.id))) return 'picked';
    return homeScopeAncestors(option, options.nested).some((key) => pickedKeys.has(key))
      ? 'covered'
      : null;
  };
  const toggleOpen = (key: string, to = !open.has(key)) =>
    setOpen((was) => {
      const next = new Set(was);
      if (to) next.add(key);
      else next.delete(key);
      return next;
    });
  const onKeyDown = (e: KeyboardEvent) => {
    if (searching || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return;
    if (!tree.children.has(active)) return;
    e.preventDefault();
    // The arrows follow the reading direction.
    const rtl = getComputedStyle(e.currentTarget).direction === 'rtl';
    toggleOpen(active, (e.key === 'ArrowRight') !== rtl);
  };
  const select = (option: HomeScopeOption) => onToggle(option.kind, option.id);

  return (
    <Command filter={matchWords} value={active} onValueChange={setActive} onKeyDown={onKeyDown}>
      <CommandInput
        autoFocus
        value={query}
        onValueChange={setQuery}
        placeholder={placeholder}
        aria-label={placeholder}
      />
      <HomeScopePicked picked={picked} onRemove={select} onClear={onClear} />
      <CommandList className="max-h-95">
        <CommandEmpty>{tCommon('nothingFound')}</CommandEmpty>
        {searching ? (
          GROUPS.filter(({ kind }) => options[kind].length > 0).map(({ kind, heading }) => (
            <CommandGroup key={kind} heading={t(heading)}>
              {options[kind].map((option) => (
                <HomeScopeRow
                  key={option.id}
                  value={homeScopeKey(kind, option.id)}
                  option={option}
                  state={stateOf(option)}
                  onSelect={() => select(option)}
                />
              ))}
            </CommandGroup>
          ))
        ) : (
          <HomeScopeTree
            tree={tree}
            open={open}
            stateOf={stateOf}
            onOpenChange={toggleOpen}
            onSelect={select}
          />
        )}
      </CommandList>
    </Command>
  );
}
