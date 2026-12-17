import { useState } from 'react';
import { Clock2Icon } from 'lucide-react';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { formatTimeOfDay, parseTimeOfDay } from '@/utils/timeOfDay';

// A typed time of day, shown on the user's clock. A native time input shows the browser's
// clock whatever the account says, so the field is plain text. The value is "HH:mm",
// written back on Enter or when the field loses focus; text that is no time is dropped.
export default function TimeInput({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  function commit() {
    if (draft === null) return;
    const time = parseTimeOfDay(draft);
    setDraft(null);
    if (time && time !== value) onChange(time);
  }

  return (
    <InputGroup>
      <InputGroupInput
        id={id}
        autoComplete="off"
        value={draft ?? formatTimeOfDay(value)}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          commit();
        }}
      />
      <InputGroupAddon align="inline-end">
        <Clock2Icon className="text-muted-foreground" />
      </InputGroupAddon>
    </InputGroup>
  );
}
