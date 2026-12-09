'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuditSettings, useSetAuditSettings } from './useAuditLog';

export default function AuditRetention() {
  const t = useTranslations('zuna.auditLog');
  const settings = useAuditSettings();
  const save = useSetAuditSettings();
  const [days, setDays] = useState('');
  useEffect(() => {
    if (settings.data) setDays(String(settings.data.retentionDays));
  }, [settings.data]);
  const value = Number(days);
  const valid = Number.isInteger(value) && value >= 1 && value <= 3650;

  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!valid) return;
        save.mutate(
          { retentionDays: value },
          { onSuccess: () => toast.success(t('retentionSaved')) },
        );
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor="audit-retention">{t('retention')}</Label>
        <Input
          id="audit-retention"
          type="number"
          min={1}
          max={3650}
          value={days}
          onChange={(event) => setDays(event.target.value)}
          className="w-32"
        />
      </div>
      <Button
        type="submit"
        disabled={!valid || save.isPending || value === settings.data?.retentionDays}
      >
        {t('save')}
      </Button>
      <p className="basis-full text-xs text-muted-foreground">{t('retentionHint')}</p>
    </form>
  );
}
