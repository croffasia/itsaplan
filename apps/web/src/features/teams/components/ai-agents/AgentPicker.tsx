import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { groupInOrder } from '@/utils/groupInOrder';
import { pickGroupHeading, pickGroupKey } from '../../utils/agentPickGroup';
import { AgentListSearch } from './AgentListSearch';
import type { AgentPickItem } from './AgentPickList';
import { AgentPickerGroup } from './AgentPickerGroup';

// Every item a section offers, by group, each with a box that turns it on or off for the agent
// and, when it has one, its description behind an "i". Select all and Clear all act on what
// the search leaves, over the whole list and in each group of more than one item. `footer`
// holds the ways to add an item the team does not have yet.
export function AgentPicker({
  items,
  selected,
  onToggle,
  searchPlaceholder,
  footer,
}: {
  items: AgentPickItem[];
  selected: number[];
  onToggle: (ids: number[], on: boolean) => void;
  searchPlaceholder: string;
  footer?: ReactNode;
}) {
  const t = useTranslations('teams.agents');
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const matches = items.filter(
    (item) =>
      !q ||
      [item.name, item.group, item.groupNote, item.note, item.description, item.search].some(
        (text) => text?.toLowerCase().includes(q),
      ),
  );
  const groups = groupInOrder(matches, pickGroupKey);
  const ids = matches.map((item) => item.id);

  return (
    <div className="flex flex-col">
      <div className="space-y-1 p-1">
        <AgentListSearch value={query} onChange={setQuery} placeholder={searchPlaceholder} />
        {matches.length > 1 && (
          <div className="flex justify-end gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 px-2 text-xs"
              disabled={ids.every((id) => selected.includes(id))}
              onClick={() => onToggle(ids, true)}
            >
              {t('selectAll')}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 px-2 text-xs"
              disabled={!ids.some((id) => selected.includes(id))}
              onClick={() => onToggle(ids, false)}
            >
              {t('clearAll')}
            </Button>
          </div>
        )}
      </div>
      <div className="max-h-80 overflow-y-auto px-1 pb-1">
        {groups.length === 0 && (
          <p className="px-2 py-4 text-center text-xs text-muted-foreground">
            {t('noMatch', { query: query.trim() })}
          </p>
        )}
        {groups.map(([key, members], index) => (
          <AgentPickerGroup
            key={key}
            heading={pickGroupHeading(members[0])}
            items={members}
            selected={selected}
            onToggle={onToggle}
            className={index > 0 ? 'mt-1 border-t border-border/60 pt-1' : undefined}
          />
        ))}
      </div>
      {footer}
    </div>
  );
}
