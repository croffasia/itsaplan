import { Fragment, useState, type ReactNode } from 'react';
import { Check, ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import ReadOnlyPill from './ReadOnlyPill';

export interface PickItem {
  key: string;
  // What cmdk filters the row against as the user types.
  search: string;
  icon: ReactNode;
  label: string;
  selected: boolean;
  // Shown after the label, before the checkmark — a badge saying why a row reads
  // the way it does.
  trailing?: ReactNode;
  // Listed but not selectable.
  disabled?: boolean;
  // Why the row reads the way it does, on hover.
  tooltip?: ReactNode;
  onSelect: () => void;
}

// A named set of PickItems rendered under a heading. An empty group is skipped so
// no bare heading shows.
export interface PickGroup {
  heading: string;
  items: PickItem[];
}

// A Pill trigger opening a searchable list of PickItems in a popover. Closes on
// select unless `closeOnSelect` is false (labels toggle and stay open). `items`
// renders as one flat group without a heading (the default). `groups` renders one
// headed group each, after the flat items — pass either or both. `collapsible` turns the
// groups into rows that open and close; a lone group and the one holding the selected item
// start open, and a search shows every match under its heading.
export default function PopoverPick({
  trigger,
  inputPlaceholder,
  emptyText,
  items,
  groups,
  closeOnSelect = true,
  align = 'start',
  contentClassName = 'w-56',
  modal = false,
  readOnly = false,
  open: openProp,
  onOpenChange,
  defaultOpen = false,
  onCloseAutoFocus,
  footer,
  collapsible = false,
  onClear,
}: {
  trigger: ReactNode;
  inputPlaceholder: string;
  emptyText?: string;
  items?: PickItem[];
  groups?: PickGroup[];
  closeOnSelect?: boolean;
  // Which trigger edge the list lines up with: 'end' for a trigger near the right
  // of the screen, so the list opens inward instead of off-screen.
  align?: 'start' | 'center' | 'end';
  // The list width (a Tailwind class), for a list whose labels need more room.
  contentClassName?: string;
  // Set over a surface that swallows pointer events (the React Flow canvas), where
  // an outside click would otherwise not reach the popover and never dismiss it.
  modal?: boolean;
  // When true the pill is shown as-is with no popover — a read-only display of the
  // current value (public shared pages).
  readOnly?: boolean;
  // Set both to open the list from outside, for a host that opens it as a step of a flow.
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  // Opens the list on mount, for a field the person has just added.
  defaultOpen?: boolean;
  // Where the focus goes once the list has closed, for a host that keeps typing elsewhere.
  onCloseAutoFocus?: (event: Event) => void;
  // A note under the list, such as what the choice decides.
  footer?: ReactNode;
  collapsible?: boolean;
  // Takes every pick off at once, for a list that several are picked in.
  onClear?: () => void;
}) {
  const t = useTranslations('common');
  const [ownOpen, setOwnOpen] = useState(defaultOpen);
  const open = openProp ?? ownOpen;
  const [query, setQuery] = useState('');
  // Worked out on each opening: the groups may load after the picker mounts.
  const startOpened = () =>
    new Set(
      (groups ?? []).flatMap((group, i) =>
        groups?.length === 1 || group.items.some((it) => it.selected) ? [i] : [],
      ),
    );
  const [opened, setOpened] = useState(startOpened);
  const setOpen = (next: boolean) => {
    if (next) setOpened(startOpened());
    else setQuery('');
    (onOpenChange ?? setOwnOpen)(next);
  };
  const toggleGroup = (i: number) =>
    setOpened((was) => {
      const next = new Set(was);
      if (!next.delete(i)) next.add(i);
      return next;
    });

  if (readOnly) return <ReadOnlyPill>{trigger}</ReadOnlyPill>;

  const anyPicked = [...(items ?? []), ...(groups ?? []).flatMap((group) => group.items)].some(
    (it) => it.selected,
  );

  const renderItem = (it: PickItem, className?: string) => {
    const row = (
      <CommandItem
        key={it.key}
        value={it.search}
        disabled={it.disabled}
        className={className}
        onSelect={() => {
          it.onSelect();
          if (closeOnSelect) setOpen(false);
        }}
      >
        {it.icon}
        <span className="flex-1 truncate">{it.label}</span>
        {it.trailing}
        {it.selected && <Check />}
      </CommandItem>
    );
    if (!it.tooltip) return row;
    // A disabled row takes no pointer events, so the wrapper is what the tooltip
    // listens on.
    return (
      <Tooltip key={it.key}>
        <TooltipTrigger asChild>
          <div>{row}</div>
        </TooltipTrigger>
        <TooltipContent>{it.tooltip}</TooltipContent>
      </Tooltip>
    );
  };

  return (
    <Popover modal={modal} open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        className={cn('p-0', contentClassName)}
        align={align}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <Command>
          <CommandInput placeholder={inputPlaceholder} value={query} onValueChange={setQuery} />
          {onClear && (
            <div className="flex justify-end px-1 pt-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-xs"
                disabled={!anyPicked}
                // The focus stays in the search, and Enter here does not pick the row the list marks.
                onMouseDown={(event) => event.preventDefault()}
                onKeyDown={(event) => event.key === 'Enter' && event.stopPropagation()}
                onClick={onClear}
              >
                {t('clearAll')}
              </Button>
            </div>
          )}
          <CommandList>
            {emptyText && <CommandEmpty>{emptyText}</CommandEmpty>}
            {items && items.length > 0 && (
              <CommandGroup>{items.map((it) => renderItem(it))}</CommandGroup>
            )}
            {collapsible && query.trim() === '' ? (
              <CommandGroup>
                {groups?.map(
                  (group, i) =>
                    group.items.length > 0 && (
                      <Fragment key={i}>
                        <CommandItem
                          value={`group-${i}`}
                          aria-expanded={opened.has(i)}
                          onSelect={() => toggleGroup(i)}
                          className="font-medium"
                        >
                          <ChevronRight
                            className={opened.has(i) ? 'rotate-90' : 'rtl:rotate-180'}
                          />
                          <span dir="auto" className="flex-1 truncate">
                            {group.heading}
                          </span>
                        </CommandItem>
                        {opened.has(i) && group.items.map((it) => renderItem(it, 'ps-8'))}
                      </Fragment>
                    ),
                )}
              </CommandGroup>
            ) : (
              groups?.map(
                (group, i) =>
                  group.items.length > 0 && (
                    <CommandGroup key={i} heading={group.heading}>
                      {group.items.map((it) => renderItem(it))}
                    </CommandGroup>
                  ),
              )
            )}
          </CommandList>
        </Command>
        {footer && <p className="border-t px-3 py-2 text-xs text-muted-foreground">{footer}</p>}
      </PopoverContent>
    </Popover>
  );
}
