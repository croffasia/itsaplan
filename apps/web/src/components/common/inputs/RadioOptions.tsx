import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface RadioOption<T extends string> {
  value: T;
  label: string;
  hint?: string;
  destructive?: boolean;
  disabled?: boolean;
  // Shown under the option while it is selected.
  detail?: ReactNode;
}

// A choice as rows of radio options, the selected row highlighted.
export default function RadioOptions<T extends string>({
  name,
  legend,
  legendClassName,
  options,
  value,
  onSelect,
}: {
  name: string;
  legend: ReactNode;
  legendClassName?: string;
  options: RadioOption<T>[];
  value: T | null;
  onSelect: (value: T) => void;
}) {
  return (
    <fieldset className="min-w-0 space-y-1">
      <legend className={cn('mb-2 text-sm font-medium', legendClassName)}>{legend}</legend>
      {options.map((option) => {
        const selected = value === option.value;
        return (
          <div
            key={option.value}
            className={cn(
              'rounded-lg px-3 py-2.5 transition-colors',
              selected ? 'bg-secondary' : 'hover:bg-accent',
            )}
          >
            <label className="flex cursor-pointer gap-3">
              <input
                type="radio"
                name={name}
                checked={selected}
                disabled={option.disabled}
                onChange={() => onSelect(option.value)}
                className="mt-1 size-4 shrink-0 cursor-pointer accent-foreground disabled:cursor-default"
              />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span
                  className={cn('text-sm font-medium', option.destructive && 'text-destructive')}
                >
                  {option.label}
                </span>
                {option.hint && (
                  <span className="text-sm text-muted-foreground">{option.hint}</span>
                )}
              </span>
            </label>
            {selected && option.detail && <div className="mt-2 ps-7">{option.detail}</div>}
          </div>
        );
      })}
    </fieldset>
  );
}
