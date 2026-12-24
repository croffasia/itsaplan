import { Check, ChevronRight } from 'lucide-react';
import type { Command } from '@/utils/commands';
import { commandValue } from '@/utils/commandFilter';
import { CommandItem, CommandShortcut } from '@/components/ui/command';

// One command row in the palette. cmdk matches on the value. The label is also passed
// on its own, so commandFilter can rank a match in it first.
export default function CommandPaletteRow({
  command,
  onRun,
}: {
  command: Command;
  onRun: (command: Command) => void;
}) {
  return (
    <CommandItem
      value={commandValue(command)}
      keywords={[command.label]}
      onSelect={() => onRun(command)}
      className={
        command.destructive ? 'text-destructive data-[selected=true]:text-destructive' : undefined
      }
    >
      {command.icon}
      <span className="flex-1 truncate">{command.label}</span>
      {command.checked && <Check className="size-4" />}
      {command.submenu && <ChevronRight className="size-4 text-muted-foreground rtl:rotate-180" />}
      {command.shortcut && <CommandShortcut>{command.shortcut}</CommandShortcut>}
    </CommandItem>
  );
}
