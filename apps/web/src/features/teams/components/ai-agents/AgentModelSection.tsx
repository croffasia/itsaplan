'use client';

import { useState } from 'react';
import { Cpu, KeyRound, Plus } from 'lucide-react';
import type {
  IntegrationMeta,
  IntegrationOption,
  ProviderModel,
} from '@/lib/api/endpoints/integrations';
import { useTeamQuery } from '@/services/teams.service';
import { Button } from '@/components/ui/button';
import { CredentialDialog } from '../integrations/CredentialDialog';
import { useAgentSection } from '../../context/agentSection';
import type { AgentFormValue } from '../../utils/agentForm';
import { integrationOf } from '@/utils/integrationLabels';
import { TeamFormSection } from '../TeamFormSection';
import { AgentEmptyNotice } from './AgentEmptyNotice';
import AgentCredentialField from './AgentCredentialField';
import AgentModelField from './AgentModelField';
import { useTranslations } from 'next-intl';

// Which provider key the agent runs on and which model of that provider. Only
// internal agents have it. With no provider key on the team both pickers are
// replaced by a notice; who may add credentials adds one from it, and the new one is
// picked.
export default function AgentModelSection({
  open,
  onOpenChange,
  value,
  onChange,
  credentials,
  catalog,
  models,
  modelsLoading,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: AgentFormValue;
  onChange: (patch: Partial<AgentFormValue>) => void;
  credentials: IntegrationOption[];
  catalog: IntegrationMeta[];
  models: ProviderModel[];
  modelsLoading: boolean;
}) {
  const t = useTranslations('teams.agents');
  const { teamId } = useAgentSection();
  const team = useTeamQuery(teamId).data;
  const canAdd = team?.permissions.integrations.create ?? false;
  const [adding, setAdding] = useState(false);
  const credentialLabel = (c: IntegrationOption) => {
    const integration = integrationOf(catalog, c.integrationKey).label;
    return c.label ? `${integration} · ${c.label}` : integration;
  };

  return (
    <TeamFormSection
      open={open}
      onOpenChange={onOpenChange}
      icon={Cpu}
      title={t('model')}
      hint={t('modelHint')}
    >
      {credentials.length === 0 ? (
        <AgentEmptyNotice
          icon={KeyRound}
          title={t('noCredential')}
          hint={t(canAdd ? 'noCredentialHint' : 'noCredentialAsk')}
        >
          {canAdd && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="h-8 gap-1.5"
              onClick={() => setAdding(true)}
            >
              <Plus className="size-3.5" />
              {t('addKey')}
            </Button>
          )}
        </AgentEmptyNotice>
      ) : (
        <div className="flex flex-wrap gap-3">
          <div className="max-w-[250px] min-w-0 flex-1 basis-44 space-y-1.5">
            <span className="text-sm font-medium">{t('credential')}</span>
            <AgentCredentialField
              value={value.modelCredentialId}
              credentials={credentials}
              label={credentialLabel}
              onChange={(id) =>
                // Switching provider clears the model: the models are per credential.
                onChange(
                  id === value.modelCredentialId
                    ? { modelCredentialId: id }
                    : { modelCredentialId: id, model: '' },
                )
              }
            />
          </div>
          <div className="max-w-[250px] min-w-0 flex-1 basis-44 space-y-1.5">
            <span className="text-sm font-medium">{t('model')}</span>
            <AgentModelField
              value={value.model}
              onChange={(model) => onChange({ model })}
              models={models}
              loading={modelsLoading}
              disabled={value.modelCredentialId == null}
            />
          </div>
        </div>
      )}
      {/* Portaled out of the agent form in the page but not in React, so its form would
          submit the agent form too. */}
      <div className="contents" onSubmit={(e) => e.stopPropagation()}>
        {adding && team && (
          <CredentialDialog
            teamId={teamId}
            teamName={team.name}
            catalog={catalog}
            existing={null}
            kind="llm"
            onClose={(created) => {
              if (created && integrationOf(catalog, created.integrationKey).kind === 'llm')
                onChange({ modelCredentialId: created.id, model: '' });
              setAdding(false);
            }}
          />
        )}
      </div>
    </TeamFormSection>
  );
}
