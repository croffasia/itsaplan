'use client';

import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { useEventLabel } from './useEventLabel';
import { MATTERMOST_EVENTS, type MattermostEvent } from './useMattermost';

export default function MattermostEventPicker({
  idPrefix,
  value,
  onChange,
}: {
  idPrefix: string;
  value: MattermostEvent[];
  onChange: (next: MattermostEvent[]) => void;
}) {
  const label = useEventLabel();
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {MATTERMOST_EVENTS.map((event) => {
        const id = `${idPrefix}-${event}`;
        return (
          <div key={event} className="flex items-center gap-2">
            <Checkbox
              id={id}
              checked={value.includes(event)}
              onCheckedChange={(checked) =>
                onChange(
                  checked
                    ? MATTERMOST_EVENTS.filter((one) => one === event || value.includes(one))
                    : value.filter((one) => one !== event),
                )
              }
            />
            <Label htmlFor={id} className="font-normal">
              {label(event)}
            </Label>
          </div>
        );
      })}
    </div>
  );
}
