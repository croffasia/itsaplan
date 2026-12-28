import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useSlugRedirects } from '@/services/slugs.service';

// The URL slug of a team or a workspace, typed in lower case. While the value does not fit
// the pattern, the hint gives way to what a slug takes, and while it is the previous slug of
// another team or workspace, to a warning that its old links stop working. `own` holds the
// slugs of the team or workspace edited here.
export default function TeamSlugField({
  id,
  value,
  invalid,
  hint,
  own,
  placeholder,
  onChange,
}: {
  id: string;
  value: string;
  invalid: boolean;
  hint: string;
  own: (string | null)[];
  placeholder?: string;
  onChange: (value: string) => void;
}) {
  const t = useTranslations('teams.info');
  const redirects = useSlugRedirects(value.trim(), own);
  let note = hint;
  let tone = 'text-muted-foreground';
  if (invalid) {
    note = t('slugInvalid');
    tone = 'text-destructive';
  } else if (redirects) {
    note = t('slugRedirects');
    tone = 'text-warning';
  }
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
      <p id={`${id}-hint`} className={cn('text-xs', tone)}>
        {note}
      </p>
    </div>
  );
}
