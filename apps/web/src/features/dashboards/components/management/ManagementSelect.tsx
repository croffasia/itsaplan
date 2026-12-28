import { useState } from 'react';

export default function ManagementSelect({
  label,
  all,
  value,
  options,
  onSelect,
}: {
  label: string;
  all: string;
  value: string;
  options: { id: string; name: string }[];
  onSelect: (value: string) => void;
}) {
  // A narrower period can have no work for the selected member. Keep the selection visible.
  const [lastName, setLastName] = useState('');
  return (
    <label className="grid min-w-0 flex-1 gap-1">
      {label}
      <select
        className="h-9 w-full rounded-md border bg-background px-2 text-sm text-foreground"
        value={value}
        onChange={(e) => {
          setLastName(e.target.selectedOptions[0].text);
          onSelect(e.target.value);
        }}
      >
        <option value="">{all}</option>
        {value && !options.some((o) => o.id === value) && (
          <option dir="auto" value={value}>
            {lastName}
          </option>
        )}
        {options.map(({ id, name }) => (
          <option dir="auto" key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}
