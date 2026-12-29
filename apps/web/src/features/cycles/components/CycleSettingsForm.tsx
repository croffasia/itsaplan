import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import type { Column } from '@/lib/api/endpoints/columns';
import type { Cycle, CycleSettings, CycleTarget } from '@/lib/api/endpoints/cycles';
import { useSaveCycleSettings } from '@/services/cycles.service';
import CycleDefaultSelect from './CycleDefaultSelect';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const STATES = ['backlog', 'unstarted', 'started'] as const;

export default function CycleSettingsForm({
  target,
  initial,
  columns,
  active,
  onClose,
}: {
  target: CycleTarget;
  initial: CycleSettings;
  columns: Column[];
  active: Cycle[];
  onClose: () => void;
}) {
  const t = useTranslations('cycles.settings');
  const common = useTranslations('common');
  const state = useTranslations('display.stateTypes');
  // A background refresh must not replace the snapshot behind this draft.
  const [expected] = useState(initial);
  const save = useSaveCycleSettings(target, expected);
  const [parallel, setParallel] = useState(initial.parallel);
  const [preferred, setPreferred] = useState(initial.defaultCycleId);
  const [rollover, setRollover] = useState(initial.rollover);
  const [checked, setChecked] = useState<(number | string)[]>([
    ...initial.columnIds,
    ...initial.states,
  ]);
  const team = 'teamId' in target;
  const choices = team ? STATES.map((id) => ({ id, name: state(id) })) : columns;
  const selected = rollover === 'selected';
  const states = selected && team ? STATES.filter((id) => checked.includes(id)) : [];
  const columnIds =
    selected && !team ? columns.map((c) => c.id).filter((id) => checked.includes(id)) : [];
  const invalid = selected && !states.length && !columnIds.length;
  const defaultCycleId = parallel && active.some((c) => c.id === preferred) ? preferred : null;

  function submit() {
    save.mutate(
      { parallel, defaultCycleId, rollover, states, columnIds },
      {
        onSuccess: () => {
          toast.success(t('saved'));
          onClose();
        },
      },
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="space-y-2">
        <Label htmlFor="cycle-rollover">{t('rollover')}</Label>
        <Select
          value={rollover}
          onValueChange={(value) => setRollover(value as CycleSettings['rollover'])}
        >
          <SelectTrigger id="cycle-rollover" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(['all', 'selected', 'none'] as const).map((mode) => (
              <SelectItem key={mode} value={mode}>
                {t(mode)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {selected && (
          <fieldset className="max-h-48 space-y-2 overflow-y-auto rounded-md border p-3">
            <legend className="px-1 text-xs text-muted-foreground">
              {team ? t('states') : t('columns')}
            </legend>
            {choices.map(({ id, name }) => (
              <Label key={id} className="flex items-center gap-2">
                <Checkbox
                  checked={checked.includes(id)}
                  onCheckedChange={(on) =>
                    setChecked((ids) => (on ? [...ids, id] : ids.filter((one) => one !== id)))
                  }
                />
                <span dir="auto" className="wrap-anywhere">
                  {name}
                </span>
              </Label>
            ))}
          </fieldset>
        )}
      </div>
      <Label className="flex items-center justify-between gap-4">
        {t('parallel')}
        <Switch checked={parallel} onCheckedChange={setParallel} />
      </Label>
      {parallel && (
        <CycleDefaultSelect active={active} value={defaultCycleId} onChange={setPreferred} />
      )}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          {common('cancel')}
        </Button>
        <Button disabled={invalid || save.isPending} onClick={submit}>
          {save.isPending ? common('saving') : common('save')}
        </Button>
      </div>
    </div>
  );
}
