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
import { matchWords } from '@/utils/filterFields';
import ReadOnlyPill from './ReadOnlyPill';

export interface PickItem {
  key: string;
  // The text the search looks in.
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
  icon?: ReactNode;
  items: PickItem[];
}

// A Pill trigger opening a searchable list of PickItems in a popover. Closes on
// select unless `closeOnSelect` is false (labels toggle and stay open). `items`
// renders as one flat group without a heading (the default). `groups` renders one
// headed group each, after the flat items — pass either or both. `collapsible` turns the
// groups into rows that open and close; a lone group and the one holding the selected item
// start open, and a search shows every match under its heading. An item among the groups is a
// row in line with their headings, picked itself.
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
  groups?: (PickGroup | PickItem)[];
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
        'items' in group && (groups?.length === 1 || group.items.some((it) => it.selected))
          ? [i]
          : [],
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

  const anyPicked = [
    ...(items ?? []),
    ...(groups ?? []).flatMap((group) => ('items' in group ? group.items : [group])),
  ].some((it) => it.selected);

  const renderItem = (it: PickItem, className?: string) => {
    const row = (
      <CommandItem
        key={it.key}
        value={it.key}
        keywords={[it.search]}
        disabled={it.disabled}
        className={className}
        onSelect={() => {
          it.onSelect();
          if (closeOnSelect) setOpen(false);
        }}
      >
        {it.icon}
        <span dir="auto" className="flex-1 truncate">
          {it.label}
        </span>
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

  const renderOpenable = (group: PickGroup | PickItem, i: number) => {
    if (!('items' in group)) {
      const icon = (
        <>
          <span aria-hidden className="size-4 shrink-0" />
          {group.icon}
        </>
      );
      return renderItem({ ...group, icon }, 'font-medium');
    }
    if (group.items.length === 0) return null;
    return (
      <Fragment key={i}>
        <CommandItem
          value={`group-${i}`}
          keywords={[group.heading]}
          aria-expanded={opened.has(i)}
          onSelect={() => toggleGroup(i)}
          className="font-medium"
        >
          <ChevronRight className={opened.has(i) ? 'rotate-90' : 'rtl:rotate-180'} />
          {group.icon}
          <span dir="auto" className="flex-1 truncate">
            {group.heading}
          </span>
        </CommandItem>
        {opened.has(i) && group.items.map((it) => renderItem(it, 'ps-8'))}
      </Fragment>
    );
  };

  const renderHeaded = (group: PickGroup | PickItem, i: number) => {
    if (!('items' in group)) return <CommandGroup key={i}>{renderItem(group)}</CommandGroup>;
    if (group.items.length === 0) return null;
    return (
      <CommandGroup
        key={i}
        heading={
          <span className="flex items-center gap-2">
            {group.icon}
            <span dir="auto" className="truncate">
              {group.heading}
            </span>
          </span>
        }
      >
        {group.items.map((it) => renderItem(it))}
      </CommandGroup>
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
        <Command filter={matchWords}>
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
              <CommandGroup>{groups?.map(renderOpenable)}</CommandGroup>
            ) : (
              groups?.map(renderHeaded)
            )}
          </CommandList>
        </Command>
        {footer && <p className="border-t px-3 py-2 text-xs text-muted-foreground">{footer}</p>}
      </PopoverContent>
    </Popover>
  );
}
