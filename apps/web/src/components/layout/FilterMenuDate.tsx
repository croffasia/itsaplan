import type { KeyboardEvent } from 'react';
import type { FilterCondition } from '@/utils/filters';
import { OPERATORS_BY_KIND, ROLLING_DUE_OPERATORS, type FieldSpec } from '@/utils/filterFields';
import { toDateStr } from '@/utils/dates';
import { newCondition, useFilterFields } from '@/hooks/useFilterFields';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';

// The step of a date field: picking a day adds the condition with it, under the
// field's first operator, which the condition can switch later.
export default function FilterMenuDate({
  spec,
  onAdd,
  onBack,
}: {
  spec: FieldSpec;
  onAdd: (condition: FilterCondition) => void;
  onBack: () => void;
}) {
  const { operatorLabel } = useFilterFields();
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Backspace') {
      e.preventDefault();
      onBack();
    }
  };
  return (
    <div
      onKeyDown={onKeyDown}
      className="max-h-(--radix-popover-content-available-height) overflow-y-auto"
    >
      {spec.kind === 'dueDate' && (
        <div className="grid grid-cols-2 gap-1 border-b p-2">
          {ROLLING_DUE_OPERATORS.map((op, index) => (
            <Button
              key={op}
              type="button"
              variant="ghost"
              size="sm"
              className="h-auto min-h-8 px-1 whitespace-normal"
              autoFocus={index === 0}
              onClick={() => onAdd({ ...newCondition(spec), op })}
            >
              {operatorLabel(op)}
            </Button>
          ))}
        </div>
      )}
      <p className="flex items-center gap-2 px-3 pt-3 text-sm text-muted-foreground [&_svg]:size-4">
        {spec.icon}
        {spec.label} {operatorLabel(OPERATORS_BY_KIND[spec.kind][0])}
      </p>
      {/* Fills the menu's width: at its own size it leaves a gap at the end. */}
      <Calendar
        mode="single"
        fixedWeeks
        autoFocus={spec.kind === 'date'}
        className="w-full"
        onSelect={(day) => day && onAdd({ ...newCondition(spec), values: [toDateStr(day)] })}
      />
    </div>
  );
}
