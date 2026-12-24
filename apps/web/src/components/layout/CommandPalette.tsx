import { Fragment, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { Command, CommandPage, CommandSection } from '@/utils/commands';
import { commandFilter, matchesOnlyLetters } from '@/utils/commandFilter';
import CommandPaletteDocuments from './CommandPaletteDocuments';
import CommandPaletteRecentIssues from './CommandPaletteRecentIssues';
import CommandPaletteResults from './CommandPaletteResults';
import CommandPaletteScope from './CommandPaletteScope';
import { usePaletteSearchScope } from './hooks/usePaletteSearchScope';
import CommandPaletteRow from '@/components/layout/CommandPaletteRow';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command';

// Command palette (⌘K). Renders the sections it is given, in order: the commands
// for the issue in front of the user, then the board, the general commands, the
// project list and every section they may open. A command with a submenu opens a
// second level (status, priority, assignee, labels); Backspace on an empty input
// goes back. Before anything is typed, the issues and documents the user opened last
// follow the commands. While the user types, CommandPaletteResults lists what the
// server matches. While a project is open, a switch narrows the search to it.
export default function CommandPalette({
  open,
  onOpenChange,
  sections,
  currentProjectKey,
  currentProjectId,
  onOpenIssue,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sections: CommandSection[];
  currentProjectKey: string | null;
  currentProjectId: number | null;
  onOpenIssue: (sequenceNumber: number) => void;
}) {
  const t = useTranslations('palette');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState<CommandPage | null>(null);
  // Counts the searches: each time the input goes from empty to text the results
  // mount afresh, so they never start from the hits of the search before.
  const [searchRun, setSearchRun] = useState(0);

  // Reset the query and the open submenu whenever the palette closes, so it
  // reopens at the top level and empty.
  useEffect(() => {
    if (!open) {
      setQuery('');
      setPage(null);
    }
  }, [open]);

  // Scroll the results back to the top on every query change; otherwise the list
  // keeps its previous scroll offset and a match can land mid-list out of view.
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const list = document.querySelector('[data-slot="command-list"]');
      if (list) list.scrollTop = 0;
    });
    return () => cancelAnimationFrame(id);
  }, [query, page]);

  const { scope, setScope } = usePaletteSearchScope();
  const searching = query.trim().length > 0;
  const close = () => onOpenChange(false);
  // cmdk keeps the groups in the order they are rendered, so the commands that match only
  // by letters are rendered after the server results.
  const looseSections = searching
    ? sections
        .map((section) => ({
          ...section,
          items: section.items.filter((command) => matchesOnlyLetters(command, query)),
        }))
        .filter((section) => section.items.length > 0)
    : [];
  const loose = new Set(looseSections.flatMap((section) => section.items));

  function changeQuery(value: string) {
    if (!searching && value.trim()) setSearchRun((run) => run + 1);
    setQuery(value);
  }

  function run(command: Command) {
    if (command.submenu) {
      setPage(command.submenu);
      setQuery('');
      return;
    }
    if (!command.keepOpen) close();
    command.run?.();
  }

  function openIssue(sequenceNumber: number) {
    close();
    onOpenIssue(sequenceNumber);
  }

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      filter={commandFilter}
      className="sm:max-w-2xl"
    >
      <CommandInput
        placeholder={page ? page.placeholder : t('placeholder')}
        value={query}
        onValueChange={changeQuery}
        // Backspace on an empty input leaves the submenu, the way a nested menu
        // closes with the left arrow.
        onKeyDown={(e) => {
          if (page && e.key === 'Backspace' && query === '') {
            e.preventDefault();
            setPage(null);
          }
        }}
      />
      {!page && currentProjectKey !== null && (
        <CommandPaletteScope scope={scope} onChange={setScope} />
      )}
      <CommandList>
        <CommandEmpty>{t('noResults')}</CommandEmpty>
        {page ? (
          <CommandGroup heading={page.heading}>
            {page.items.map((command) => (
              <CommandPaletteRow key={command.id} command={command} onRun={run} />
            ))}
          </CommandGroup>
        ) : (
          sections.map((section, i) => (
            <Fragment key={section.id}>
              {i > 0 && <CommandSeparator />}
              <CommandGroup heading={section.heading}>
                {section.items
                  .filter((command) => !loose.has(command))
                  .map((command) => (
                    <CommandPaletteRow key={command.id} command={command} onRun={run} />
                  ))}
              </CommandGroup>
            </Fragment>
          ))
        )}
        {!page && !searching && currentProjectKey !== null && (
          <>
            <CommandPaletteRecentIssues projectKey={currentProjectKey} onOpenIssue={openIssue} />
            <CommandPaletteDocuments
              projectKey={currentProjectKey}
              query=""
              enabled={open}
              onClose={close}
            />
          </>
        )}
        {!page && searching && (
          <CommandPaletteResults
            key={searchRun}
            query={query}
            projectKey={currentProjectKey}
            projectId={currentProjectId}
            allProjects={currentProjectKey === null || scope === 'all'}
            onOpenIssue={openIssue}
            onClose={close}
          >
            {looseSections.map((section) => (
              <CommandGroup key={section.id} heading={section.heading}>
                {section.items.map((command) => (
                  <CommandPaletteRow key={command.id} command={command} onRun={run} />
                ))}
              </CommandGroup>
            ))}
          </CommandPaletteResults>
        )}
      </CommandList>
    </CommandDialog>
  );
}
