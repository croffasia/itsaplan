import { useTranslations } from 'next-intl';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { CYCLE_LENGTHS } from '@/utils/cycleDefaults';

// The cycle length out of the common ones, so the end date rarely has to be picked by hand.
// `days` is the length the two dates span now; a hand-picked range shows it in days.
export default function CycleLengthPicker({
  id,
  days,
  onChange,
}: {
  id: string;
  days: number;
  onChange: (days: number) => void;
}) {
  const t = useTranslations('cycles');

  return (
    <Select
      value={CYCLE_LENGTHS.includes(days) ? String(days) : ''}
      // Radix sends '' when the value goes out of the list.
      onValueChange={(next) => next && onChange(Number(next))}
    >
      <SelectTrigger id={id} className="w-full data-[placeholder]:text-foreground">
        <SelectValue placeholder={t('days', { count: days })} />
      </SelectTrigger>
      <SelectContent position="popper">
        {CYCLE_LENGTHS.map((length) => (
          <SelectItem key={length} value={String(length)}>
            {t('weeks', { count: length / 7 })}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
