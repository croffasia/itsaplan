import { useTranslations } from 'next-intl';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export default function ReleaseSelect<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { id: T; name: string }[];
  value: T | null;
  onChange: (value: T | null) => void;
}) {
  const t = useTranslations('issue');
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <Select
        value={value === null ? 'none' : 'item:' + value}
        onValueChange={(id) =>
          onChange(options.find((option) => 'item:' + option.id === id)?.id ?? null)
        }
      >
        <SelectTrigger aria-label={label} className="w-full">
          <SelectValue placeholder={t('fields.empty')} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="none">{t('fields.empty')}</SelectItem>
          {options.map((item) => (
            <SelectItem key={item.id} value={'item:' + item.id}>
              <bdi>{item.name}</bdi>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
