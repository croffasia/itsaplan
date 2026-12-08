'use client';

import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { CredentialDialog } from '@/features/teams/components/integrations/CredentialDialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  useIntegrationCatalogQuery,
  useIntegrationOptionsQuery,
} from '@/services/integrations.service';
import { useTeamQuery } from '@/services/teams.service';
import { HTTP_SERVICE_KEY } from './useHttpTools';

// The HTTP service a new tool calls: its base URL and key.
export default function HttpToolCredentialField({
  teamId,
  value,
  onChange,
}: {
  teamId: number;
  value: number | null;
  onChange: (id: number) => void;
}) {
  const t = useTranslations('zuna.httpTools');
  const team = useTeamQuery(teamId).data;
  const catalog = useIntegrationCatalogQuery(teamId).data ?? [];
  const services = (useIntegrationOptionsQuery(teamId).data ?? []).filter(
    (option) => option.integrationKey === HTTP_SERVICE_KEY,
  );
  const [adding, setAdding] = useState(false);
  const canAdd = team?.permissions.integrations.create ?? false;

  return (
    <div className="space-y-1.5">
      <Label htmlFor="http-tool-service">{t('credential')}</Label>
      <div className="flex gap-2">
        <Select
          value={value == null ? '' : String(value)}
          onValueChange={(v) => onChange(Number(v))}
        >
          <SelectTrigger id="http-tool-service" className="flex-1">
            <SelectValue placeholder={t('chooseService')} />
          </SelectTrigger>
          <SelectContent>
            {services.map((service) => (
              <SelectItem key={service.id} value={String(service.id)}>
                {service.label ?? t('unnamedService', { id: service.id })}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {canAdd && (
          <Button
            type="button"
            variant="secondary"
            className="gap-1.5"
            onClick={() => setAdding(true)}
          >
            <Plus className="size-4" />
            {t('addService')}
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        {services.length === 0 ? t('noService') : t('credentialHint')}
      </p>
      {adding && team && (
        <CredentialDialog
          teamId={teamId}
          teamName={team.name}
          catalog={catalog}
          existing={null}
          integration={HTTP_SERVICE_KEY}
          onClose={(created) => {
            if (created) onChange(created.id);
            setAdding(false);
          }}
        />
      )}
    </div>
  );
}
