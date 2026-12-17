import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useActionExtensions } from '@/cloud';
import type { ActionEffect, ActionBlocks } from '@/lib/api/endpoints/actions';
import type { CustomField } from '@/lib/api/endpoints/customFields';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { isActiveFilterSet, type FilterSet } from '@/utils/filters';
import { hasBlocks, isEmptyEffect } from '@/utils/actions';
import { actionIcon } from '@/utils/actionIcons';
import Modal from '@/components/common/overlay/Modal';
import FilterBar from '@/components/layout/FilterBar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SettingsEffectEditor } from './SettingsEffectEditor';
import { SettingsActionIconPicker } from './SettingsActionIconPicker';
import { SettingsActionAdd, SettingsActionField } from './SettingsActionField';

// The popup editor for one action (new or existing), a row each: the name with its icon, the
// availability condition (the shared FilterBar), the effect, and the blocks of an edition's
// extensions (useActionExtensions), then the action as an issue shows it. Edits are local
// until Save; the parent decides create vs update.
export function SettingsActionDialog({
  projectKey,
  project,
  customFields,
  mode,
  initialName,
  initialIcon,
  initialCondition,
  initialEffect,
  initialExtensions,
  saving,
  onSave,
  onClose,
}: {
  projectKey: string;
  project: ProjectDetail;
  customFields: CustomField[];
  mode: 'new' | 'edit';
  initialName: string;
  initialIcon: string;
  initialCondition: FilterSet;
  initialEffect: ActionEffect;
  initialExtensions: ActionBlocks;
  saving: boolean;
  onSave: (input: {
    name: string;
    icon: string;
    condition: FilterSet;
    effect: ActionEffect;
    extensions: ActionBlocks;
  }) => void;
  onClose: () => void;
}) {
  const t = useTranslations('settings.actions');
  const tCommon = useTranslations('common');
  const [name, setName] = useState(initialName);
  const [icon, setIcon] = useState(initialIcon);
  const [condition, setCondition] = useState<FilterSet>(initialCondition);
  const [effect, setEffect] = useState<ActionEffect>(initialEffect);
  const [extensions, setExtensions] = useState<ActionBlocks>(initialExtensions);
  const extensionEntries = useActionExtensions(project);

  const isValid = name.trim().length > 0 && (!isEmptyEffect(effect) || hasBlocks(extensions));

  function submit() {
    if (!isValid) return;
    onSave({ name: name.trim(), icon, condition, effect, extensions });
  }

  function setBlock(key: string, value: unknown) {
    setExtensions(({ [key]: _, ...rest }) =>
      value === undefined ? rest : { ...rest, [key]: value },
    );
  }

  const actionLabel = mode === 'edit' ? t('save') : t('create');
  const pendingLabel = mode === 'edit' ? tCommon('saving') : t('creating');

  const Icon = actionIcon(icon);

  return (
    <Modal
      title={t(mode === 'edit' ? 'dialogEdit' : 'dialogNew')}
      scope={projectKey}
      onClose={onClose}
      wide
    >
      <form
        className="space-y-6"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-start gap-x-4 gap-y-5">
          <SettingsActionField label={tCommon('name')} htmlFor="action-name" labelClassName="pt-2">
            <div className="flex gap-2">
              <SettingsActionIconPicker value={icon} onChange={setIcon} />
              <Input
                id="action-name"
                autoFocus
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('namePlaceholder')}
                className="h-9"
              />
            </div>
          </SettingsActionField>

          <SettingsActionField label={t('availableWhen')}>
            <div className="flex flex-wrap items-center gap-1.5">
              {!isActiveFilterSet(condition) && (
                <span className="text-sm text-muted-foreground">{t('alwaysAvailable')}</span>
              )}
              <FilterBar
                filters={condition}
                onChange={setCondition}
                project={project}
                customFields={customFields}
                addButton={<SettingsActionAdd>{t('addCondition')}</SettingsActionAdd>}
              />
            </div>
          </SettingsActionField>

          <SettingsActionField label={t('thenSet')}>
            <SettingsEffectEditor effect={effect} project={project} onChange={setEffect} />
          </SettingsActionField>

          {extensionEntries.map(({ key, Editor }) => (
            <Editor
              key={key}
              project={project}
              value={extensions[key]}
              onChange={(value) => setBlock(key, value)}
            />
          ))}
        </div>

        <div className="flex items-center gap-2 border-t border-border/50 pt-4">
          <span className="text-sm text-muted-foreground">{t('preview')}</span>
          <span className="flex h-7 min-w-0 items-center gap-1.5 rounded-md bg-muted px-2.5 text-sm font-medium">
            <Icon className="size-3.5 shrink-0" />
            {name.trim() && <span className="truncate">{name.trim()}</span>}
          </span>
          <Button
            type="button"
            variant="ghost"
            className="ms-auto"
            onClick={onClose}
            disabled={saving}
          >
            {tCommon('cancel')}
          </Button>
          <Button type="submit" disabled={!isValid || saving}>
            {saving ? pendingLabel : actionLabel}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
