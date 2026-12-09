import { Fragment } from 'react';
import { CommandGroup } from '@/components/ui/command';
import { homeScopeKey } from '@/utils/homeScope';
import type { HomeScopeOption, HomeScopeOptionTree } from '@/utils/homeScopeOptions';
import HomeScopeRow, { type HomeScopeRowState } from './HomeScopeRow';

// The scope picker without a search: the workspaces, their teams and their projects, each level
// shown under an opened value.
export default function HomeScopeTree({
  tree,
  open,
  stateOf,
  onOpenChange,
  onSelect,
}: {
  tree: HomeScopeOptionTree;
  open: Set<string>;
  stateOf: (option: HomeScopeOption) => HomeScopeRowState;
  onOpenChange: (key: string) => void;
  onSelect: (option: HomeScopeOption) => void;
}) {
  const row = (option: HomeScopeOption, depth: number) => {
    const key = homeScopeKey(option.kind, option.id);
    const under = tree.children.get(key) ?? [];
    const opened = open.has(key);
    return (
      <Fragment key={key}>
        <HomeScopeRow
          value={key}
          option={option}
          state={stateOf(option)}
          depth={depth}
          open={under.length > 0 ? opened : undefined}
          onOpenChange={() => onOpenChange(key)}
          onSelect={() => onSelect(option)}
        />
        {opened && under.map((child) => row(child, depth + 1))}
      </Fragment>
    );
  };
  return <CommandGroup>{tree.roots.map((option) => row(option, 0))}</CommandGroup>;
}
