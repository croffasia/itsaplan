'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import Modal from '@/components/common/overlay/Modal';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import type { PlannerIssue } from '@/lib/api/endpoints/reports';
import type { Schedule } from '../utils/plannerSchedule';
import { validReportRange } from '../utils/reportDates';

export default function PlannerScheduleDialog({
  item,
  people,
  canUnassign,
  onSave,
  onClose,
}: {
  item: PlannerIssue;
  people: { id: string; name: string }[];
  canUnassign: boolean;
  onSave: (schedule: Schedule) => Promise<void>;
  onClose: () => void;
}) {
  const t = useTranslations('reports.planner');
  const [start, setStart] = useState(item.startDate ?? '');
  const [end, setEnd] = useState(item.dueDate ?? '');
  const [assignee, setAssignee] = useState(item.assigneeId ?? '');
  const [saving, setSaving] = useState(false);
  const valid = (!start && !end) || validReportRange(start || end, end || start);
  async function save(schedule: Schedule) {
    setSaving(true);
    try {
      await onSave(schedule);
      onClose();
    } catch {
      setSaving(false);
    }
  }
  return (
    <Modal
      title={t('editSchedule')}
      scope={<span dir="ltr">{item.identifier}</span>}
      onClose={() => {
        if (!saving) onClose();
      }}
    >
      <form
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (valid && !saving)
            void save({
              startDate: start || null,
              dueDate: end || null,
              assigneeUserId: assignee || null,
            });
        }}
      >
        <label className="grid gap-1 text-sm">
          {t('startDate')}
          <Input type="date" value={start} onChange={(event) => setStart(event.target.value)} />
        </label>
        <label className="grid gap-1 text-sm">
          {t('dueDate')}
          <Input type="date" value={end} onChange={(event) => setEnd(event.target.value)} />
        </label>
        <label className="grid gap-1 text-sm">
          {t('assignee')}
          <select
            className="h-9 rounded-md border bg-background px-2"
            value={assignee}
            onChange={(event) => setAssignee(event.target.value)}
          >
            {(canUnassign || !item.assigneeId) && (
              <option value="" disabled={!canUnassign}>
                {t('unassigned')}
              </option>
            )}
            {item.assigneeId && !people.some(({ id }) => id === item.assigneeId) && (
              <option value={item.assigneeId}>{item.assigneeName}</option>
            )}
            {people.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={saving || (!item.startDate && !item.dueDate)}
            onClick={() =>
              void save({ startDate: null, dueDate: null, assigneeUserId: item.assigneeId })
            }
          >
            {t('unschedule')}
          </Button>
          {canUnassign && (
            <Button
              type="button"
              variant="outline"
              disabled={saving || (!item.startDate && !item.dueDate && !item.assigneeId)}
              onClick={() => void save({ startDate: null, dueDate: null, assigneeUserId: null })}
            >
              {t('clearSchedule')}
            </Button>
          )}
          <Button type="submit" disabled={!valid || saving}>
            {t('saveSchedule')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
