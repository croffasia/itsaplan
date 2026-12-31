'use client';

import { useState, type KeyboardEvent } from 'react';
import { useTranslations } from 'next-intl';
import type { WorklogInput } from '@/lib/api/endpoints/worklogs';
import { toDateStr } from '@/utils/dates';
import { parseMinutes, formatMinutes } from '@/utils/estimate';
import { BARE_PILLS } from '@/utils/barePills';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import DatePill from '@/components/common/fields/DatePill';

const NOTE_MAX = 500;
const DAY_MINUTES = 24 * 60;

type FormProps = {
  day?: string;
  saving: boolean;
  onCancel: () => void;
} & (
  | { entry?: undefined; onSubmit: (input: WorklogInput) => void }
  | { entry: Required<WorklogInput>; onSubmit: (patch: Partial<WorklogInput>) => void }
);

// The form behind a time entry, used both for a new one and for changing one that
// is there. The time is typed the way the estimate is ('1h 30m'), and text it
// cannot read leaves the form open. A new entry's day is `day`, or today, and the
// calendar offers no later one, which is also what the API accepts.
export default function WorklogForm({ entry, day, saving, onSubmit, onCancel }: FormProps) {
  // Compare with the values the editor opened with, even after a background refresh.
  const [original] = useState(entry);
  const t = useTranslations('issue.worklog');
  const tCommon = useTranslations('common');
  const [time, setTime] = useState(entry ? formatMinutes(entry.minutes) : '');
  const [spentOn, setSpentOn] = useState(entry?.spentOn ?? day ?? toDateStr(new Date()));
  const [note, setNote] = useState(entry?.note ?? '');

  // Text the parser cannot read and a typed zero both come out as no time, which is
  // not an entry.
  const minutes = parseMinutes(time) ?? 0;
  const canSave = minutes > 0 && minutes <= DAY_MINUTES && !saving;

  function submit() {
    if (!canSave) return;
    const text = note.trim() || null;
    if (!entry || !original) return onSubmit({ minutes, spentOn, note: text });
    const patch: Partial<WorklogInput> = {};
    if (minutes !== original.minutes) patch.minutes = minutes;
    if (spentOn !== original.spentOn) patch.spentOn = spentOn;
    if (note !== (original.note ?? '')) patch.note = text;
    onSubmit(patch);
  }

  // An Escape that goes on from here also closes the issue the form is on. The calendar's own
  // Escape is told apart by its target: a dialog around the form prevents every Escape.
  function cancelOnEscape(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key !== 'Escape' || !e.currentTarget.contains(e.target as Node)) return;
    e.preventDefault();
    e.stopPropagation();
    onCancel();
  }

  function onTimeKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') submit();
  }

  function onNoteKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      submit();
    }
  }

  return (
    <div
      className="overflow-hidden rounded-lg border bg-muted/20 shadow-xs transition-[border-color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/30"
      onKeyDown={cancelOnEscape}
    >
      <div className="flex items-start gap-3 px-3 py-2.5 text-sm">
        <input
          autoFocus
          readOnly={saving}
          value={time}
          placeholder={t('timePlaceholder')}
          aria-label={t('time')}
          dir="ltr"
          className="w-16 shrink-0 bg-transparent font-medium tabular-nums outline-none placeholder:font-normal placeholder:text-subtle-foreground"
          onChange={(e) => setTime(e.target.value)}
          onKeyDown={onTimeKeyDown}
        />
        <span aria-hidden className="mt-0.5 h-4 border-s" />
        <textarea
          readOnly={saving}
          value={note}
          rows={1}
          placeholder={t('notePlaceholder')}
          aria-label={t('note')}
          maxLength={NOTE_MAX}
          dir="auto"
          className="field-sizing-content min-h-5 min-w-0 flex-1 resize-none bg-transparent outline-none placeholder:text-subtle-foreground"
          onChange={(e) => setNote(e.target.value)}
          onKeyDown={onNoteKeyDown}
        />
      </div>

      <div
        className={cn(
          'flex items-center justify-between gap-2 border-t py-2 ps-1 pe-2.5',
          BARE_PILLS,
        )}
      >
        <DatePill
          readOnly={saving}
          value={spentOn}
          onChange={(value) => value && setSpentOn(value)}
          clearable={false}
          disabled={{ after: new Date() }}
        />
        <div className="flex items-center gap-1.5">
          <Button variant="ghost" size="sm" onClick={onCancel}>
            {tCommon('cancel')}
          </Button>
          <Button size="sm" disabled={!canSave} onClick={submit}>
            {tCommon('save')}
          </Button>
        </div>
      </div>
    </div>
  );
}
