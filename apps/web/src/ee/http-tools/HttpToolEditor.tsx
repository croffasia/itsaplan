'use client';

import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import type { ToolEditorProps } from '@/features/teams/types/toolSource';
import Modal from '@/components/common/overlay/Modal';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { useTeamQuery } from '@/services/teams.service';
import HttpToolForm from './HttpToolForm';
import HttpToolView from './HttpToolView';
import { useHttpTool } from './useHttpTools';

// Creates an HTTP tool, or opens one the team has. Keyed on the tool, so the form starts
// from it once it has loaded.
export default function HttpToolEditor({ teamId, tool, onClose, onCreated }: ToolEditorProps) {
  const t = useTranslations('zuna.httpTools');
  const team = useTeamQuery(teamId).data;
  const existing = useHttpTool(teamId, tool?.id ?? null);
  const canEdit = team?.permissions.agent_tools.edit ?? false;

  return (
    <Modal
      title={tool ? t('editTitle') : t('newTitle')}
      description={t('dialogDescription')}
      scope={team?.name}
      onClose={onClose}
      wide
    >
      {tool && !existing.data && <ListSkeleton rows={4} rowClassName="h-9" />}
      {tool && existing.data && !canEdit && <HttpToolView tool={existing.data} onClose={onClose} />}
      {(!tool || (existing.data && canEdit)) && (
        <HttpToolForm
          teamId={teamId}
          existing={existing.data ?? null}
          onSaved={(saved) => {
            toast.success(tool ? t('saved') : t('created'));
            if (!tool) onCreated?.(saved.agentToolId);
            onClose();
          }}
          onCancel={onClose}
        />
      )}
    </Modal>
  );
}
