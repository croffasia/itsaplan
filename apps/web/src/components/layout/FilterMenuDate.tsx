import type { KeyboardEvent } from 'react';
import { OPERATORS_BY_KIND, type FieldSpec } from '@/utils/filterFields';
import { toDateStr } from '@/utils/dates';
import { useFilterFields } from '@/hooks/useFilterFields';
import { Calendar } from '@/components/ui/calendar';
import FilterMenuBackButton from '@/components/layout/FilterMenuBackButton';

// The step of a date field: picking a day adds the condition with it, under the
// field's first operator, which the condition can switch later.
export default function FilterMenuDate({
  spec,
  onAdd,
  onBack,
}: {
  spec: FieldSpec;
  onAdd: (day: string) => void;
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
    <div onKeyDown={onKeyDown}>
      <p className="flex items-center gap-2 ps-1.5 pe-3 pt-2 text-sm text-muted-foreground [&_svg]:size-4">
        <FilterMenuBackButton onBack={onBack} />
        {spec.icon}
        {spec.label} {operatorLabel(OPERATORS_BY_KIND[spec.kind][0])}
      </p>
      {/* Fills the menu's width: at its own size it leaves a gap at the end. */}
      <Calendar
        mode="single"
        fixedWeeks
        autoFocus
        className="w-full"
        onSelect={(day) => day && onAdd(toDateStr(day))}
      />
    </div>
  );
}
