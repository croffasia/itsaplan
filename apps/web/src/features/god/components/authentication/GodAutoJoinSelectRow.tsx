'use client';

import SettingsRow from '@/components/common/page/SettingsRow';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export interface GodAutoJoinOption {
  value: string;
  label: string;
  disabled?: boolean;
}

// One setting of the auto-join section: a choice from a list.
export default function GodAutoJoinSelectRow({
  title,
  description,
  note,
  value,
  options,
  onChange,
  disabled,
}: {
  title: string;
  description: string;
  note?: string;
  value: string;
  options: GodAutoJoinOption[];
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  return (
    <SettingsRow
      title={title}
      description={description}
      note={note}
      control={
        <Select value={value} onValueChange={onChange} disabled={disabled}>
          <SelectTrigger className="w-40 shrink-0 sm:w-64" aria-label={title}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value} disabled={option.disabled}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      }
    />
  );
}
