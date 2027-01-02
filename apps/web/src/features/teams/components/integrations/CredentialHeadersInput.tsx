import { Plus, Trash } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import SecretInput from '@/components/common/inputs/SecretInput';
import type { HeaderEntry } from '../../hooks/useCredentialForm';

// Editable list of HTTP header name/value pairs. Values of previously saved headers are
// never returned by the API; leaving a stored header's value blank keeps it on edit.
export function CredentialHeadersInput({
  idPrefix,
  rows,
  onChange,
}: {
  idPrefix: string;
  rows: HeaderEntry[];
  onChange: (rows: HeaderEntry[]) => void;
}) {
  const t = useTranslations('teams.integrations');

  function updateRow(index: number, patch: Partial<HeaderEntry>) {
    onChange(
      rows.map((row, i) => {
        if (i !== index) return row;
        const next = { ...row, ...patch };
        if (patch.name !== undefined && patch.name !== row.name) next.stored = false;
        return next;
      }),
    );
  }

  function removeRow(index: number) {
    onChange(rows.filter((_, i) => i !== index));
  }

  function addRow() {
    onChange([...rows, { name: '', value: '' }]);
  }

  return (
    <div className="space-y-2">
      {rows.map((row, index) => (
        <div key={index} className="flex items-start gap-2">
          <Input
            id={`${idPrefix}-name-${index}`}
            dir="ltr"
            autoComplete="off"
            value={row.name}
            onChange={(e) => updateRow(index, { name: e.target.value })}
            placeholder={t('headerNamePlaceholder')}
            aria-label={t('headerName')}
            className="w-2/5 shrink-0 font-mono text-xs"
          />
          <div className="min-w-0 flex-1" dir="ltr">
            <SecretInput
              id={`${idPrefix}-value-${index}`}
              value={row.value}
              onChange={(value) => updateRow(index, { value })}
              hasStored={false}
              placeholder={row.stored ? t('keepStoredHeader') : t('headerValuePlaceholder')}
            />
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-9 shrink-0 text-muted-foreground hover:text-destructive"
            onClick={() => removeRow(index)}
            aria-label={t('removeHeader')}
          >
            <Trash className="size-4" />
          </Button>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5" onClick={addRow}>
        <Plus className="size-3.5" />
        {t('addHeader')}
      </Button>
    </div>
  );
}
