import { useRef, useState, type ReactNode } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import InlineTextField from '@/components/common/fields/InlineTextField';
import type { TextFieldType } from '@/utils/fieldText';

// The editor of a text, number or link field, opened from a cell. Text the field cannot
// hold keeps it open, so it is not lost unseen; Escape still closes it.
export function CustomFieldPopover({
  trigger,
  name,
  fieldType,
  value,
  onSave,
}: {
  trigger: ReactNode;
  name: string;
  fieldType: TextFieldType;
  value: string | number | null;
  onSave: (value: string | number | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const content = useRef<HTMLDivElement>(null);

  // A click outside closes the popover by itself. Closing it here as well would make a click
  // on the same cell open it again.
  function closeFromInside() {
    if (content.current?.contains(document.activeElement)) setOpen(false);
  }

  return (
    <Popover open={open} onOpenChange={(next) => (next || !invalid) && setOpen(next)}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        ref={content}
        className="w-auto p-2"
        align="start"
        onEscapeKeyDown={() => setOpen(false)}
      >
        <InlineTextField
          name={name}
          fieldType={fieldType}
          value={value}
          onSave={onSave}
          onInvalidChange={setInvalid}
          onDone={closeFromInside}
        />
      </PopoverContent>
    </Popover>
  );
}
