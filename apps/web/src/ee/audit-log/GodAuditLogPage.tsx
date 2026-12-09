'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import GodSectionPage from '@/features/god/components/GodSectionPage';
import AuditLogTable from './AuditLogTable';
import AuditRetention from './AuditRetention';

// The instance's own events, or with the switch every workspace's too.
export default function GodAuditLogPage() {
  const t = useTranslations('zuna.auditLog');
  const [all, setAll] = useState(false);
  return (
    <GodSectionPage slug="audit-log" widthClassName="max-w-none">
      <div className="space-y-6">
        <AuditRetention />
        <div className="flex items-center gap-2">
          <Switch id="audit-all" checked={all} onCheckedChange={setAll} />
          <Label htmlFor="audit-all">{t('allWorkspaces')}</Label>
        </div>
        <AuditLogTable path="/god/audit-log" all={all} />
      </div>
    </GodSectionPage>
  );
}
