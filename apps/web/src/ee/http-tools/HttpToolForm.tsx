'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import HttpToolCredentialField from './HttpToolCredentialField';
import HttpToolParamList from './HttpToolParamList';
import { HTTP_METHODS, useSaveHttpTool, type HttpTool, type HttpToolInput } from './useHttpTools';

const NAME = /^[a-z][a-z0-9_]*$/;

function initial(tool: HttpTool | null): HttpToolInput {
  return {
    name: tool?.name ?? '',
    label: tool?.label ?? '',
    description: tool?.description ?? '',
    method: tool?.method ?? 'GET',
    path: tool?.path ?? '/',
    params: tool?.params ?? [],
  };
}

export default function HttpToolForm({
  teamId,
  existing,
  onSaved,
  onCancel,
}: {
  teamId: number;
  existing: HttpTool | null;
  onSaved: (tool: HttpTool) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('zuna.httpTools');
  const tCommon = useTranslations('common');
  const save = useSaveHttpTool(teamId, existing?.agentToolId ?? null);
  const [value, setValue] = useState(() => initial(existing));
  const [credentialId, setCredentialId] = useState<number | null>(existing?.credentialId ?? null);
  const patch = (next: Partial<HttpToolInput>) => setValue((current) => ({ ...current, ...next }));
  const valid =
    credentialId != null &&
    NAME.test(value.name) &&
    value.label.trim() !== '' &&
    value.description.trim() !== '' &&
    value.path.startsWith('/') &&
    value.params.every((p) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(p.name));

  return (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (valid) save.mutate({ ...value, credentialId: credentialId! }, { onSuccess: onSaved });
      }}
    >
      {existing ? (
        <div className="space-y-1.5">
          <p className="text-sm font-medium">{t('credential')}</p>
          <p dir="auto" className="text-sm">
            {existing.credentialLabel ?? '—'}
          </p>
          <p className="text-xs text-muted-foreground">{t('credentialKept')}</p>
        </div>
      ) : (
        <HttpToolCredentialField teamId={teamId} value={credentialId} onChange={setCredentialId} />
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="http-tool-label">{t('label')}</Label>
          <Input
            id="http-tool-label"
            dir="auto"
            autoFocus
            maxLength={120}
            placeholder={t('labelPlaceholder')}
            value={value.label}
            onChange={(e) => patch({ label: e.target.value })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="http-tool-name">{t('name')}</Label>
          <Input
            id="http-tool-name"
            dir="ltr"
            className="font-mono"
            maxLength={64}
            placeholder="get_post"
            value={value.name}
            onChange={(e) => patch({ name: e.target.value })}
          />
          <p className="text-xs text-muted-foreground">{t('nameHint')}</p>
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="http-tool-description">{t('description')}</Label>
        <Textarea
          id="http-tool-description"
          dir="auto"
          rows={2}
          maxLength={1000}
          placeholder={t('descriptionPlaceholder')}
          value={value.description}
          onChange={(e) => patch({ description: e.target.value })}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="http-tool-path">{t('request')}</Label>
        <div dir="ltr" className="flex gap-2">
          <Select
            value={value.method}
            onValueChange={(v) => patch({ method: v as HttpToolInput['method'] })}
          >
            <SelectTrigger className="w-28" aria-label={t('method')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {HTTP_METHODS.map((method) => (
                <SelectItem key={method} value={method}>
                  {method}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            id="http-tool-path"
            className="flex-1 font-mono"
            maxLength={500}
            placeholder="/posts/{id}"
            value={value.path}
            onChange={(e) => patch({ path: e.target.value })}
          />
        </div>
        <p className="text-xs text-muted-foreground">{t('pathHint', { example: '{id}' })}</p>
      </div>
      <HttpToolParamList value={value} onChange={(params) => patch({ params })} />
      <div className="flex justify-end gap-2 border-t border-border/50 pt-4">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={save.isPending}>
          {tCommon('cancel')}
        </Button>
        <Button type="submit" disabled={!valid || save.isPending}>
          {save.isPending ? t('saving') : existing ? t('save') : t('create')}
        </Button>
      </div>
    </form>
  );
}
