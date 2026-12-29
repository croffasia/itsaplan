import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '@/components/ui/select';

export default function MatrixSelect({
  label,
  value,
  options,
  onChange,
  empty,
}: {
  label: string;
  value: string;
  options: [string, string][];
  onChange: (value: string) => void;
  empty?: string;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground">
      {label}
      <Select
        value={value ? 'v:' + value : 'empty'}
        onValueChange={(selected) => onChange(selected === 'empty' ? '' : selected.slice(2))}
      >
        <SelectTrigger aria-label={label} size="sm" className="w-full min-w-0 text-foreground">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {empty && <SelectItem value="empty">{empty}</SelectItem>}
          {options.map(([key, text]) => (
            <SelectItem key={key} value={'v:' + key}>
              <span dir="auto">{text}</span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </label>
  );
}
