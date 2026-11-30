import { useState } from 'react';
import type { FilterValue } from '@/utils/filters';
import type { FieldSpec } from '@/utils/filterFields';
import FilterMenuFields from '@/components/layout/FilterMenuFields';
import FilterValuesMenu from '@/components/layout/FilterValuesMenu';

const noCount = () => undefined;

// A filter made of the values ticked in each field, for lists of any length: it opens
// on the fields, picking one lists its values with a search, and the search over the
// fields finds the values of every field. A single field opens on its values. The
// work items filter builds its conditions from the same steps (FilterCommandMenu).
export default function FilterPickerMenu({
  specs,
  checkedOf,
  onToggle,
}: {
  specs: FieldSpec[];
  checkedOf: (field: string) => FilterValue[];
  onToggle: (field: string, value: FilterValue) => void;
}) {
  const single = specs.length === 1 ? specs[0] : undefined;
  const [fieldKey, setFieldKey] = useState<string | null>(single?.field ?? null);
  const spec = specs.find((one) => one.field === fieldKey);

  if (spec?.options) {
    return (
      <FilterValuesMenu
        spec={spec}
        selected={checkedOf(spec.field)}
        countOf={noCount}
        onToggle={(value) => onToggle(spec.field, value)}
        onBack={single ? undefined : () => setFieldKey(null)}
      />
    );
  }
  return (
    <FilterMenuFields
      specs={specs}
      countOf={noCount}
      checkedOf={checkedOf}
      onField={(field) => setFieldKey(field.field)}
      onValue={(field, value) => onToggle(field.field, value)}
    />
  );
}
