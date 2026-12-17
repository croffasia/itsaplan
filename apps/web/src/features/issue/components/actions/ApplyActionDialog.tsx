import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { useActionExtensions } from '@/cloud';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import { useEffectText } from '@/hooks/useEffectText';
import { ApiError } from '@/lib/api/core/client';
import type { ActionDef, ActionInputs } from '@/lib/api/endpoints/actions';
import type { Issue } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { useUpdateIssue } from '@/services/issues.service';
import { qk } from '@/services/queryKeys';
import {
  availableActionEffect,
  describeEffect,
  extensionsOf,
  hasBlocks,
  isEmptyEffect,
} from '@/utils/actions';

export function ApplyActionDialog({
  project,
  issue,
  action,
  onClose,
}: {
  project: ProjectDetail;
  issue: Issue;
  action: ActionDef;
  onClose: () => void;
}) {
  const t = useTranslations('issue.actions');
  const qc = useQueryClient();
  const projectKey = project.project.ref;
  const updateIssue = useUpdateIssue(projectKey);
  const effect = availableActionEffect(action.effect, project, issue);
  const effectText = useEffectText();
  const lines = describeEffect(effect, project, effectText);
  const extensions = extensionsOf(action.extensions, useActionExtensions(project));
  const [inputs, setInputs] = useState<ActionInputs>({});

  async function confirm() {
    try {
      await updateIssue.mutateAsync({
        id: issue.id,
        patch: effect,
        action: { id: action.id, extensions: action.extensions, inputs },
      });
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      // A refusal may mean the action is no longer offered, so the lists are read again.
      const lists = qc.invalidateQueries({ queryKey: qk.actions(projectKey) });
      // Part of the action is applied and toasted as such; the dialog closes so it is not
      // applied twice.
      if (error.code === 'ACTION_RUN_FAILED') return onClose();
      if (error.code !== 'ACTION_EFFECT_CHANGED') throw error;
      await Promise.all([lists, qc.invalidateQueries({ queryKey: qk.project(projectKey) })]);
    }
    onClose();
  }

  return (
    <ConfirmDialog
      title={action.name}
      confirmLabel={t('apply')}
      confirmDisabled={isEmptyEffect(effect) && !hasBlocks(action.extensions)}
      onConfirm={confirm}
      onClose={onClose}
    >
      <div className="text-sm text-muted-foreground">
        <p>
          {t.rich('applyDescription', {
            action: action.name,
            v: (chunks: ReactNode) => <span className="font-medium text-foreground">{chunks}</span>,
          })}
        </p>
        {(lines.length > 0 || extensions.length > 0) && (
          <ul className="mt-2 space-y-0.5">
            {lines.map((line) => (
              <li key={line.key} className="text-foreground">
                {line.text}
              </li>
            ))}
            {extensions.map(({ key, Summary }) => (
              <li key={key} className="text-foreground">
                <Summary project={project} value={action.extensions[key]} />
              </li>
            ))}
          </ul>
        )}
        {extensions.map(
          ({ key, Confirm }) =>
            Confirm && (
              <div key={key} className="mt-3">
                <Confirm
                  project={project}
                  issue={issue}
                  value={action.extensions[key]}
                  input={inputs[key]}
                  onInput={(input) => setInputs((prev) => ({ ...prev, [key]: input }))}
                />
              </div>
            ),
        )}
      </div>
    </ConfirmDialog>
  );
}
