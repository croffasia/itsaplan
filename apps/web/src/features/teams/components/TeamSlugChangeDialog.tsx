import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { SLUG_PATTERN } from '@/utils/teamSlug';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import TeamSlugField from './TeamSlugField';

const code = (chunks: ReactNode) => (
  <span dir="ltr" className="font-mono font-medium text-foreground">
    {chunks}
  </span>
);

// Changes the URL of a team or a workspace. Paths with the old slug lead to the new one, and
// only the last old slug does: one kept from an earlier change stops working.
export default function TeamSlugChangeDialog({
  prefix,
  current,
  previous,
  hint,
  placeholder,
  onSave,
  onClose,
}: {
  // What comes before the slug in a path: '' for a workspace, '/acme' for a team of acme.
  prefix: string;
  // Null for a team without a slug, which paths name by its id.
  current: string | null;
  previous: string | null;
  hint: string;
  placeholder?: string;
  onSave: (slug: string) => Promise<void>;
  onClose: () => void;
}) {
  const t = useTranslations('teams.slugChange');
  const tCommon = useTranslations('common');
  const [value, setValue] = useState(current ?? '');
  const slug = value.trim();
  const valid = SLUG_PATTERN.test(slug);
  const changes = valid && slug !== current;
  const url = (one: string) => `${prefix}/${one}`;

  return (
    <ConfirmDialog
      title={t('confirm')}
      confirmLabel={tCommon('save')}
      confirmDisabled={!changes}
      destructive={false}
      onConfirm={() => onSave(slug)}
      onClose={onClose}
    >
      <div className="space-y-4">
        <TeamSlugField
          id="slug-change"
          value={value}
          invalid={slug !== '' && !valid}
          hint={hint}
          own={[current, previous]}
          placeholder={placeholder}
          onChange={setValue}
        />
        {changes && current && (
          <div className="space-y-2 text-sm text-muted-foreground">
            <p>{t.rich('redirect', { from: url(current), to: url(slug), code })}</p>
            {previous && previous !== slug && (
              <p>{t.rich('lost', { previous: url(previous), code })}</p>
            )}
            <p>{t.rich('once', { from: url(current), code })}</p>
          </div>
        )}
      </div>
    </ConfirmDialog>
  );
}
