import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type {
  ConfigField,
  CredentialCheck,
  IntegrationCredential,
  IntegrationMeta,
} from '@/lib/api/endpoints/integrations';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { CredentialFormState } from '../../hooks/useCredentialForm';
import { TeamFormSection } from '../TeamFormSection';
import { CredentialCheckStatus } from './CredentialCheckStatus';
import { CredentialField } from './CredentialField';

function secretStatus(check: CredentialCheck | null): 'valid' | 'invalid' | undefined {
  if (check === 'valid') return 'valid';
  if (check === 'rejected' || check === 'unavailable') return 'invalid';
  return undefined;
}

// The fields of an integration's credential and its label, as the credential form fills them.
// A field with a group is listed in that group's section, after the fields with none. A
// section starts open when a field of it is required or holds a value.
export function CredentialInputs({
  meta,
  existing,
  form,
}: {
  meta: IntegrationMeta;
  existing: IntegrationCredential | null;
  form: CredentialFormState;
}) {
  const t = useTranslations('teams.integrations');
  const fields = meta.credentialSchema;
  const filled = (field: ConfigField) => {
    const value = form.values[field.key];
    if (field.type === 'boolean') return value === true;
    if (value) return true;
    return field.type === 'secret' && existing?.redacted[field.key] != null;
  };
  const groups = [...new Set(fields.flatMap((field) => (field.group ? [field.group] : [])))];
  const [open, setOpen] = useState(
    () =>
      new Set(
        groups.filter((group) =>
          fields.some((field) => field.group === group && (field.required || filled(field))),
        ),
      ),
  );
  // The check's answer is shown on the first secret, the field it is usually about.
  const checkedField = fields.find((field) => field.type === 'secret')?.key;

  const toggle = (group: string, next: boolean) =>
    setOpen((current) => {
      const updated = new Set(current);
      if (next) updated.add(group);
      else updated.delete(group);
      return updated;
    });

  const input = (field: ConfigField) => (
    <div key={field.key} className="space-y-1.5">
      <CredentialField
        field={field}
        value={form.values[field.key]}
        existing={existing}
        status={field.key === checkedField ? secretStatus(form.check) : undefined}
        onChange={(value) => form.setField(field.key, value)}
      />
      {field.key === checkedField && (
        <CredentialCheckStatus check={form.check} integration={meta.label} />
      )}
    </div>
  );

  return (
    <>
      {fields.filter((field) => !field.group).map(input)}

      {groups.map((group) => (
        <TeamFormSection
          key={group}
          title={group}
          open={open.has(group)}
          onOpenChange={(next) => toggle(group, next)}
        >
          {fields.filter((field) => field.group === group).map(input)}
        </TeamFormSection>
      ))}

      <div className="space-y-1.5">
        <Label htmlFor="credential-label">{t('label')}</Label>
        <Input
          id="credential-label"
          autoComplete="off"
          value={form.label}
          onChange={(e) => form.setLabel(e.target.value)}
          placeholder={t('labelPlaceholder')}
        />
        <p className="text-xs text-muted-foreground">{t('labelHint')}</p>
      </div>
    </>
  );
}
