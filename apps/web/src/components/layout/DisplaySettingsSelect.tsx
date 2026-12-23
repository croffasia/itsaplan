import { useState } from 'react';
import GhostSelectTrigger from '@/components/common/fields/GhostSelectTrigger';
import { Select, SelectContent, SelectItem, SelectValue } from '@/components/ui/select';

export default function DisplaySettingsSelect({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}) {
  // A closed Radix Select still renders all its items to find the selected label.
  // The Display popover renders several of these on every open, so the label is
  // passed in and the items render from the first focus or open. They stay mounted
  // after that: a focused closed trigger picks an item by typed letters, and the
  // list animates out on close.
  const [used, setUsed] = useState(false);
  return (
    <Select value={value} onValueChange={onChange} onOpenChange={(open) => open && setUsed(true)}>
      <GhostSelectTrigger
        size="sm"
        className="font-medium data-[size=sm]:h-7"
        onFocus={() => setUsed(true)}
      >
        <SelectValue>{options.find((o) => o.value === value)?.label}</SelectValue>
      </GhostSelectTrigger>
      {used && (
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      )}
    </Select>
  );
}
