import { useTranslations } from 'next-intl';
import type { Column } from '@/lib/api/endpoints/columns';
import { colorDot } from '@/components/common/fields/colorDot';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { STATE_TYPES } from '@/utils/fieldOptions';

// The state the issues move to, grouped by state type as on the states page, so two
// states of the same name are told apart by their group and color.
export default function SettingsDeleteStateTarget({
  columns,
  value,
  onChange,
}: {
  columns: Column[];
  value: number | null;
  onChange: (columnId: number) => void;
}) {
  const t = useTranslations('settings.states');
  const tStateType = useTranslations('display.stateTypes');
  return (
    <Select value={value != null ? String(value) : ''} onValueChange={(v) => onChange(Number(v))}>
      <SelectTrigger className="w-full" aria-label={t('selectState')}>
        <SelectValue placeholder={t('selectState')} />
      </SelectTrigger>
      <SelectContent>
        {STATE_TYPES.map((type) => {
          const group = columns.filter((c) => c.stateType === type);
          if (group.length === 0) return null;
          return (
            <SelectGroup key={type}>
              <SelectLabel>{tStateType(type)}</SelectLabel>
              {group.map((c) => (
                <SelectItem key={c.id} value={String(c.id)}>
                  {colorDot(c.color)}
                  <span dir="auto">{c.name}</span>
                </SelectItem>
              ))}
            </SelectGroup>
          );
        })}
      </SelectContent>
    </Select>
  );
}
