'use client';

import { useState, type ChangeEvent, type ComponentProps } from 'react';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

type Props = Pick<
  ComponentProps<'input'>,
  | 'id'
  | 'className'
  | 'maxLength'
  | 'disabled'
  | 'type'
  | 'min'
  | 'max'
  | 'step'
  | 'inputMode'
  | 'aria-label'
> & {
  value: string;
  valid?: (draft: string) => boolean;
  onSave: (value: string) => Promise<unknown>;
  // A textarea, which keeps Enter for a new line.
  multiline?: boolean;
  rows?: number;
};

// A field of a settings page that saves itself when it loses focus, or on Enter. A value
// `valid` refuses stays in the field, marked, and is not saved.
export default function AutosaveInput({
  value,
  valid = (draft) => draft.trim() !== '',
  onSave,
  multiline = false,
  rows,
  ...props
}: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  const ok = draft === null || valid(draft);

  async function commit() {
    if (draft === null || !ok) return;
    const next = draft.trim();
    if (next === value) return setDraft(null);
    try {
      await onSave(next);
      setDraft(null);
    } catch {
      // The failure already surfaced through the global mutation error toast.
    }
  }

  const field = {
    value: draft ?? value,
    'aria-invalid': !ok,
    onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft(e.target.value),
    onBlur: () => void commit(),
  };
  if (multiline) {
    const { id, className, maxLength, disabled } = props;
    return (
      <Textarea
        {...{ id, className, maxLength, disabled, rows }}
        aria-label={props['aria-label']}
        {...field}
      />
    );
  }
  return (
    <Input
      {...props}
      {...field}
      onKeyDown={(e) => {
        // Enter that confirms an IME composition is not the end of the value.
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur();
      }}
    />
  );
}
