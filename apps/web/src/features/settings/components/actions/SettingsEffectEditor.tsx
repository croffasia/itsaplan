import { Fragment } from 'react';
import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ActionEffect } from '@/lib/api/endpoints/actions';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { EFFECT_FIELD_KEYS, effectFieldKeys, type EffectFieldKey } from '@/utils/actions';
import { useEffectText } from '@/hooks/useEffectText';
import AssigneeSelect from '@/components/common/fields/AssigneeSelect';
import DatePill from '@/components/common/fields/DatePill';
import LabelsSelect from '@/components/common/fields/LabelsSelect';
import PrioritySelect from '@/components/common/fields/PrioritySelect';
import StatusSelect from '@/components/common/fields/StatusSelect';
import TypeSelect from '@/components/common/fields/TypeSelect';
import { SettingsActionAdd } from './SettingsActionField';

// The default value used when a field is first added to an effect. null on a
// nullable field means "clear it" on apply; the user then picks a real value.
function defaultEffectValue(
  key: EffectFieldKey,
  project: ProjectDetail,
): ActionEffect[EffectFieldKey] {
  switch (key) {
    case 'columnId':
      return project.columns[0]?.id ?? 0;
    case 'labelIds':
      return [];
    default:
      return null;
  }
}

// The value control for one set effect field, reusing the issue field selectors
// so the effect is edited exactly like the issue property it sets.
function EffectValue({
  effect,
  fieldKey,
  project,
  onChange,
}: {
  effect: ActionEffect;
  fieldKey: EffectFieldKey;
  project: ProjectDetail;
  onChange: (v: ActionEffect[EffectFieldKey]) => void;
}) {
  const t = useTranslations('settings.actions');
  switch (fieldKey) {
    case 'columnId':
      return (
        <StatusSelect
          columns={project.columns}
          value={effect.columnId ?? project.columns[0]?.id ?? 0}
          onChange={onChange}
        />
      );
    case 'assigneeUserId':
      return (
        <AssigneeSelect
          assignees={project.assignees}
          value={effect.assigneeUserId ?? null}
          onChange={onChange}
        />
      );
    case 'priority':
      return <PrioritySelect value={effect.priority ?? ''} onChange={(v) => onChange(v || null)} />;
    case 'typeId':
      return (
        <TypeSelect
          issueTypes={project.issueTypes}
          value={effect.typeId ?? null}
          onChange={onChange}
        />
      );
    case 'startDate':
      return (
        <DatePill value={effect.startDate ?? null} placeholder={t('setDate')} onChange={onChange} />
      );
    case 'dueDate':
      return (
        <DatePill value={effect.dueDate ?? null} placeholder={t('setDate')} onChange={onChange} />
      );
    case 'labelIds': {
      const ids = effect.labelIds ?? [];
      const toggle = (id: number) =>
        onChange(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
      return (
        <LabelsSelect
          labels={project.labels}
          groups={project.labelGroups}
          value={ids}
          onToggle={toggle}
        />
      );
    }
  }
}

export function SettingsEffectEditor({
  effect,
  project,
  onChange,
}: {
  effect: ActionEffect;
  project: ProjectDetail;
  onChange: (e: ActionEffect) => void;
}) {
  const t = useTranslations('settings.actions');
  const effectText = useEffectText();
  const setKeys = effectFieldKeys(effect);
  const available = EFFECT_FIELD_KEYS.filter((k) => !(k in effect));

  const setValue = (key: EffectFieldKey, value: ActionEffect[EffectFieldKey]) =>
    onChange({ ...effect, [key]: value });
  const removeKey = (key: EffectFieldKey) => {
    const next = { ...effect };
    delete next[key];
    onChange(next);
  };
  const addKey = (key: EffectFieldKey) =>
    onChange({ ...effect, [key]: defaultEffectValue(key, project) });

  return (
    <div>
      {setKeys.length > 0 && (
        <div className="grid grid-cols-[110px_1fr] items-center gap-x-3 gap-y-2.5">
          {setKeys.map((key) => (
            <Fragment key={key}>
              <div className="text-sm text-muted-foreground">{effectText.field(key)}</div>
              <div className="flex items-center gap-1.5">
                <EffectValue
                  effect={effect}
                  fieldKey={key}
                  project={project}
                  onChange={(v) => setValue(key, v)}
                />
                <button
                  type="button"
                  onClick={() => removeKey(key)}
                  title={t('removeField')}
                  className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                >
                  <X className="size-4" />
                </button>
              </div>
            </Fragment>
          ))}
        </div>
      )}
      {available.length > 0 && (
        <div className={`flex flex-wrap gap-1.5 ${setKeys.length > 0 ? 'mt-3' : ''}`}>
          {available.map((key) => (
            <SettingsActionAdd key={key} onClick={() => addKey(key)}>
              {effectText.field(key)}
            </SettingsActionAdd>
          ))}
        </div>
      )}
    </div>
  );
}
