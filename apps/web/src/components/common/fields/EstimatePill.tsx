'use client';

import { useId, useRef, useState } from 'react';
import { Clock, Hash } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { formatMinutes, parseEstimateMinutes, parsePoints } from '@/utils/estimate';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { Pill } from '@/components/common/fields/Pill';
import ReadOnlyPill from '@/components/common/fields/ReadOnlyPill';

const KINDS = {
  points: {
    name: 'estimatePoints',
    error: 'estimatePointsInvalid',
    icon: <Hash />,
    format: (value: number) => String(value),
    parse: parsePoints,
  },
  time: {
    name: 'estimateTime',
    error: 'estimateTimeInvalid',
    icon: <Clock />,
    format: formatMinutes,
    parse: parseEstimateMinutes,
  },
} as const;

export type EstimateKind = keyof typeof KINDS;

// One estimate on the issue: a pill showing the value, turning into a text field
// when clicked. An empty field clears the estimate; text the kind cannot read keeps
// the field open.
export default function EstimatePill({
  kind,
  value,
  placeholder,
  onChange,
  onInvalidChange,
  readOnly,
  defaultEditing = false,
}: {
  kind: EstimateKind;
  value: number | null;
  // What the pill says while it is empty, the name of the field by default.
  placeholder?: string;
  onChange: (value: number | null) => void;
  // For a form that must not be sent while the field holds text it cannot read.
  onInvalidChange?: (invalid: boolean) => void;
  readOnly?: boolean;
  // Starts in the input, for a field the person has just added.
  defaultEditing?: boolean;
}) {
  const t = useTranslations('issue.fields');
  const { icon, format, parse } = KINDS[kind];
  const name = t(KINDS[kind].name);

  const [editing, setEditing] = useState(defaultEditing);
  const [draft, setDraft] = useState('');
  const [invalid, setInvalid] = useState(false);
  const errorId = useId();
  // The text the field opened with. Left as it was, it saves nothing, so a value that
  // someone else changed meanwhile stays.
  const opened = useRef('');
  // Escape leaves the field through blur as well, and the blur must not save.
  const canceled = useRef(false);

  const text = draft.trim();
  const parsed = parse(text);

  // A value stored before the limit, or imported, can be left as it was.
  function isUnreadable() {
    return text !== '' && parsed == null && text !== opened.current;
  }

  function markInvalid(next: boolean) {
    setInvalid(next);
    onInvalidChange?.(next);
  }

  function startEditing() {
    opened.current = value == null ? '' : format(value);
    setDraft(opened.current);
    canceled.current = false;
    setEditing(true);
  }

  function commit() {
    if (!canceled.current && isUnreadable()) {
      markInvalid(true);
      return;
    }
    markInvalid(false);
    setEditing(false);
    if (!canceled.current && text !== opened.current && parsed !== value) onChange(parsed);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Escape') {
      canceled.current = true;
      e.currentTarget.blur();
    }
    if (e.key === 'Enter') {
      // The new issue dialog would take the same Enter as the one that creates the issue.
      e.stopPropagation();
      if (isUnreadable()) markInvalid(true);
      else e.currentTarget.blur();
    }
  }

  const pill = (
    <Pill active={value != null} onClick={startEditing}>
      {icon}
      <span className="truncate">{value == null ? (placeholder ?? name) : format(value)}</span>
    </Pill>
  );

  if (readOnly) return <ReadOnlyPill>{pill}</ReadOnlyPill>;
  if (!editing) return pill;
  return (
    <div className="w-44 max-w-full">
      <InputGroup className="h-7 rounded-full">
        <InputGroupInput
          autoFocus
          data-own-escape
          aria-label={name}
          value={draft}
          placeholder={kind === 'time' ? t('estimateTimePlaceholder') : name}
          aria-invalid={invalid}
          aria-describedby={invalid ? errorId : undefined}
          className="h-full"
          onChange={(e) => {
            setDraft(e.target.value);
            markInvalid(false);
          }}
          onBlur={commit}
          onKeyDown={onKeyDown}
        />
        {parsed != null && text !== format(parsed) && (
          <InputGroupAddon align="inline-end" className="pr-0 text-xs">
            <span className="pe-3">= {format(parsed)}</span>
          </InputGroupAddon>
        )}
      </InputGroup>
      {invalid && (
        <p id={errorId} className="px-2.5 py-1 text-xs text-destructive">
          {t(KINDS[kind].error)}
        </p>
      )}
    </div>
  );
}
