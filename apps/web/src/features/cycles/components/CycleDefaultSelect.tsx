import { useTranslations } from 'next-intl';
import type { Cycle } from '@/lib/api/endpoints/cycles';
import { formatShortDate } from '@/utils/dates';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export default function CycleDefaultSelect({
  active,
  value,
  onChange,
}: {
  active: Cycle[];
  value: number | null;
  onChange: (id: number | null) => void;
}) {
  const t = useTranslations('cycles.settings');
  return (
    <div className="space-y-2">
      <Label htmlFor="default-cycle">{t('current')}</Label>
      <Select
        value={String(value ?? 'auto')}
        onValueChange={(value) => onChange(value === 'auto' ? null : Number(value))}
      >
        <SelectTrigger id="default-cycle" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="auto">{t('auto')}</SelectItem>
          {active.map((c) => (
            <SelectItem key={c.id} value={String(c.id)}>
              <bdi>{c.name}</bdi> ({formatShortDate(c.startDate)} – {formatShortDate(c.endDate)})
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
