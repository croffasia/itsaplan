import { useId, type ComponentProps } from 'react';
import { Calendar } from 'lucide-react';
import DatePill from '@/components/common/fields/DatePill';
import PickField from '@/components/common/fields/PickField';
import { Label } from '@/components/ui/label';
import { formatDate } from '@/utils/dates';

// The first or the last day of a cycle. A `locked` one, of a running or finished cycle, is plain
// text: a control that opens nothing would read as editable.
export default function CycleDateField({
  label,
  value,
  locked,
  disabled,
  onChange,
}: {
  label: string;
  value: string;
  locked: boolean;
  disabled: ComponentProps<typeof DatePill>['disabled'];
  onChange: (date: string) => void;
}) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Label id={`${id}-label`} htmlFor={locked ? undefined : id}>
        {label}
      </Label>
      {locked ? (
        <span className="flex h-9 items-center text-sm">{formatDate(value)}</span>
      ) : (
        <DatePill
          value={value}
          clearable={false}
          disabled={disabled}
          onChange={(date) => date && onChange(date)}
          trigger={
            <PickField id={id} aria-labelledby={`${id}-label ${id}`} icon={Calendar}>
              <span className="truncate">{formatDate(value)}</span>
            </PickField>
          }
        />
      )}
    </div>
  );
}
