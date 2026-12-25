import { useEffect, useId, useRef, useState } from 'react';
import { Check, ExternalLink } from 'lucide-react';
import { Pill } from '@/components/common/fields/Pill';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { parseFieldText, type TextFieldType } from '@/utils/fieldText';
import { useTranslations } from 'next-intl';

// Text, number and link custom fields: a pill showing the value, turning into an input when
// clicked. Leaving the input saves it, Escape does not, and text the field cannot hold keeps
// it open.
export default function InlineTextField({
  value,
  fieldType,
  name,
  placeholder,
  onSave,
  onInvalidChange,
  onDone,
  defaultEditing = false,
}: {
  value: string | number | null;
  fieldType: TextFieldType;
  name: string;
  // What the pill says while it is empty, "Empty" by default.
  placeholder?: string;
  onSave: (v: string | number | null) => void;
  // For a form that must not be sent while the field holds text it cannot read.
  onInvalidChange?: (invalid: boolean) => void;
  // Called when the input closes, whether it saved or not.
  onDone?: () => void;
  // Starts in the input, for a field the person has just added.
  defaultEditing?: boolean;
}) {
  const t = useTranslations('issue.fields');
  const tCustom = useTranslations('issue.customFields');
  const tCommon = useTranslations('common');
  const display = value == null ? '' : String(value);
  const [editing, setEditing] = useState(defaultEditing);
  const [draft, setDraft] = useState(display);
  const [invalid, setInvalid] = useState(false);
  const errorId = useId();
  const input = useRef<HTMLInputElement>(null);
  // The text the field opened with. Left as it was, it saves nothing, so a value that
  // someone else changed meanwhile stays.
  const opened = useRef(display);
  // Escape leaves the field through blur as well, and the blur must not save.
  const canceled = useRef(false);

  const onInvalidChangeRef = useRef(onInvalidChange);
  onInvalidChangeRef.current = onInvalidChange;
  // A field that is taken off the form no longer blocks it.
  useEffect(() => () => onInvalidChangeRef.current?.(false), []);

  function markInvalid(next: boolean) {
    setInvalid(next);
    onInvalidChange?.(next);
  }

  function start() {
    opened.current = display;
    canceled.current = false;
    setDraft(display);
    setEditing(true);
  }

  function commit() {
    // A number input reports text it cannot read, such as "12-", as an empty value.
    const next = input.current?.validity.badInput ? undefined : parseFieldText(fieldType, draft);
    if (!canceled.current && next === undefined) {
      markInvalid(true);
      return;
    }
    markInvalid(false);
    setEditing(false);
    if (!canceled.current && next !== undefined && draft !== opened.current) onSave(next);
    onDone?.();
  }

  if (!editing) {
    return (
      <div className="flex min-w-0 items-center gap-1">
        <Pill active={display !== ''} onClick={start}>
          <span className="max-w-[240px] truncate" dir="auto">
            {display || (placeholder ?? t('empty'))}
          </span>
        </Pill>
        {fieldType === 'url' && display !== '' && (
          <a
            href={display}
            target="_blank"
            rel="noopener noreferrer"
            title={t('openInNewTab')}
            className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground"
          >
            <ExternalLink className="size-3.5" />
          </a>
        )}
      </div>
    );
  }

  return (
    <div className="w-64 max-w-full">
      <div className="flex items-center gap-1.5">
        <Input
          ref={input}
          type={fieldType}
          autoFocus
          data-own-escape
          value={draft}
          aria-label={name}
          aria-invalid={invalid}
          aria-describedby={invalid ? errorId : undefined}
          placeholder={fieldType === 'url' ? 'https://…' : placeholder}
          className="h-8"
          onChange={(e) => {
            setDraft(e.target.value);
            markInvalid(false);
          }}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Escape') {
              canceled.current = true;
              e.currentTarget.blur();
            }
            if (e.key === 'Enter') {
              // The new issue dialog would take the same Enter as the one that creates the issue.
              e.stopPropagation();
              commit();
            }
          }}
        />
        <Button
          variant="ghost"
          size="icon"
          className="size-8 shrink-0 text-muted-foreground hover:text-foreground"
          title={tCommon('save')}
          // Keeps the focus in the input, so the click saves once.
          onMouseDown={(e) => e.preventDefault()}
          onClick={commit}
        >
          <Check className="size-4" />
        </Button>
      </div>
      {invalid && (
        <p id={errorId} className="px-1 py-1 text-xs text-destructive">
          {tCustom(fieldType === 'url' ? 'urlInvalid' : 'numberInvalid')}
        </p>
      )}
    </div>
  );
}
