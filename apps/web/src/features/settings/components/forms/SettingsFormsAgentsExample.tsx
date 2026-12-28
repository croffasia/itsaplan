'use client';

import { ChevronDown, Crown, Plus } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import Avatar from '@/components/common/Avatar';
import { useSession } from '@/lib/auth-client';
import SettingsFormsExampleInput from './SettingsFormsExampleInput';
import SettingsFormsFieldGroup from './SettingsFormsFieldGroup';
import SettingsFormsFieldRow from './SettingsFormsFieldRow';
import SettingsFormsProNote from './SettingsFormsProNote';

const ACTIONS = ['refund', 'payInvoice'] as const;

// A channel for the requests of agents, filled in: what goes there, who decides and by when.
export default function SettingsFormsAgentsExample() {
  const t = useTranslations('sections.previews.forms.agents');
  const tFields = useTranslations('sections.channels.fields');
  const tRules = useTranslations('sections.channels.rules');
  const tFilters = useTranslations('filters');
  const format = useFormatter();
  const person = useSession().data?.user;
  const chevron = <ChevronDown className="ms-auto size-4 shrink-0 text-muted-foreground" />;

  return (
    <div className="space-y-6">
      <SettingsFormsFieldGroup>
        <SettingsFormsFieldRow label={tFields('name')}>
          <SettingsFormsExampleInput>{t('nameValue')}</SettingsFormsExampleInput>
        </SettingsFormsFieldRow>
        <SettingsFormsFieldRow
          label={tFields('description')}
          hint={tFields('descriptionHint')}
          tall
        >
          <SettingsFormsExampleInput className="min-h-16 items-start py-2">
            {t('descriptionValue')}
          </SettingsFormsExampleInput>
        </SettingsFormsFieldRow>
      </SettingsFormsFieldGroup>
      <SettingsFormsFieldGroup title={tFields('incoming')}>
        <SettingsFormsFieldRow label={tFields('actions')} hint={tFields('actionsHint')}>
          <SettingsFormsExampleInput>
            {ACTIONS.map((action) => (
              <span
                key={action}
                className="truncate rounded-md bg-foreground/10 px-2 py-0.5 text-xs"
              >
                {t(`actionValues.${action}`)}
              </span>
            ))}
            {chevron}
          </SettingsFormsExampleInput>
        </SettingsFormsFieldRow>
        <SettingsFormsFieldRow label={tFields('conditions')} hint={tFields('conditionsHint')}>
          <SettingsFormsExampleInput className="text-muted-foreground">
            <Plus className="size-4 shrink-0" />
            {tFilters('add')}
          </SettingsFormsExampleInput>
        </SettingsFormsFieldRow>
      </SettingsFormsFieldGroup>
      <SettingsFormsFieldGroup title={tFields('decider')}>
        <SettingsFormsFieldRow label={tFields('person')}>
          <SettingsFormsExampleInput>
            <Crown className="size-4 shrink-0 text-muted-foreground" />
            {tRules('owner')}
            {chevron}
          </SettingsFormsExampleInput>
        </SettingsFormsFieldRow>
        <SettingsFormsFieldRow
          label={tFields('deadline')}
          hint={<SettingsFormsProNote>{tFields('deadlinePlans')}</SettingsFormsProNote>}
        >
          <div className="grid grid-cols-[auto_auto_minmax(0,1fr)] items-center gap-2 text-sm">
            <SettingsFormsExampleInput>
              {format.number(4, { style: 'unit', unit: 'hour', unitDisplay: 'long' })}
              {chevron}
            </SettingsFormsExampleInput>
            <span className="text-muted-foreground">{tFields('passTo')}</span>
            <SettingsFormsExampleInput>
              {person && (
                <>
                  <Avatar name={person.name} image={person.image} />
                  <span className="truncate">{person.name}</span>
                </>
              )}
              {chevron}
            </SettingsFormsExampleInput>
          </div>
        </SettingsFormsFieldRow>
      </SettingsFormsFieldGroup>
    </div>
  );
}
