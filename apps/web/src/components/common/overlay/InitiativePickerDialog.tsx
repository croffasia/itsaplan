import { useState } from 'react';
import { Check, CircleDashed, Globe, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { LinkableInitiative } from '@/lib/api/endpoints/initiatives';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useLinkableInitiativesQuery } from '@/services/initiatives.service';
import { STATUS_META } from '@/utils/initiativeMeta';
import { colorDot } from '@/components/common/fields/colorDot';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';

// Picks the initiative an issue joins, searched on the server among those it can join. With no
// search it offers the most recently active ones of the project `projectId`, or of the workspace.
// `value` is the issue's initiative, undefined for several issues, and a "No initiative" row
// removes it. `onCreate`, when the person may create one, adds a button that makes a new
// initiative instead.
export default function InitiativePickerDialog({
  workspaceId,
  projectId,
  value,
  onPick,
  onCreate,
  onClose,
}: {
  workspaceId: number | null;
  projectId?: number;
  value: number | null | undefined;
  onPick: (initiative: LinkableInitiative | null) => void;
  onCreate?: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('initiatives.select');
  const tGlobal = useTranslations('initiatives.global');
  const [query, setQuery] = useState('');
  const search = useDebouncedValue(query, 250).trim();
  const found = useLinkableInitiativesQuery(workspaceId, {
    search: search || undefined,
    projectId,
  }).data;

  return (
    // The server filters and orders the results, so cmdk must not filter them again.
    <CommandDialog open onOpenChange={onClose} shouldFilter={false} title={t('label')}>
      <CommandInput placeholder={t('search')} value={query} onValueChange={setQuery} />
      <CommandList>
        <CommandEmpty>{search ? t('noMatches') : t('empty')}</CommandEmpty>
        {!search && value !== null && (
          <CommandGroup>
            <CommandItem value="none" onSelect={() => onPick(null)}>
              <CircleDashed />
              {t('none')}
            </CommandItem>
          </CommandGroup>
        )}
        {found && found.length > 0 && (
          <CommandGroup heading={search ? undefined : t('recent')}>
            {found.map((it) => (
              <CommandItem key={it.id} value={String(it.id)} onSelect={() => onPick(it)}>
                {colorDot(STATUS_META[it.status].color)}
                <span className="flex-1 truncate" dir="auto">
                  {it.title}
                </span>
                <span className="flex max-w-36 shrink-0 items-center gap-1 text-xs text-muted-foreground">
                  {it.team ? (
                    <span className="truncate" dir="auto">
                      {it.team.name}
                    </span>
                  ) : (
                    <>
                      <Globe className="size-3 text-sky-600 dark:text-sky-300" />
                      {tGlobal('chip')}
                    </>
                  )}
                </span>
                {it.id === value && <Check />}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
      </CommandList>
      {onCreate && (
        <button
          type="button"
          className="flex w-full items-center gap-2 border-t px-3 py-2.5 text-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground"
          onClick={onCreate}
        >
          <Plus className="size-4" />
          {t('create')}
        </button>
      )}
    </CommandDialog>
  );
}
