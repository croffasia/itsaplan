import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

// The URL slug of a team or a workspace, typed in lower case. While the value does not fit
// the pattern, the hint gives way to what a slug takes.
export default function TeamSlugField({
  id,
  value,
  invalid,
  hint,
  placeholder,
  onChange,
}: {
  id: string;
  value: string;
  invalid: boolean;
  hint: string;
  placeholder?: string;
  onChange: (value: string) => void;
}) {
  const t = useTranslations('teams.info');
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{t('slug')}</Label>
      <Input
        id={id}
        value={value}
        placeholder={placeholder}
        dir="ltr"
        aria-invalid={invalid}
        aria-describedby={`${id}-hint`}
        onChange={(e) => onChange(e.target.value.toLowerCase())}
      />
      <p
        id={`${id}-hint`}
        className={cn('text-xs', invalid ? 'text-destructive' : 'text-muted-foreground')}
      >
        {invalid ? t('slugInvalid') : hint}
      </p>
    </div>
  );
}
