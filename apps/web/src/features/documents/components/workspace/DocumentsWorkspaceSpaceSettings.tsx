'use client';

import { useState } from 'react';
import { UserCheck, Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import DialogPlaceName from '@/components/common/overlay/DialogPlaceName';
import Modal from '@/components/common/overlay/Modal';
import { Skeleton } from '@/components/ui/skeleton';
import { documentSpacePlace } from '../../hooks/useDocumentPlace';
import type { WorkspaceDocumentsSpace } from '../../hooks/useDocumentsOfWorkspace';
import {
  useDocumentSpaceSettingsQuery,
  useUpdateDocumentSpaceSettings,
} from '../../services/documents.service';
import DocumentAccessOption from '../page/DocumentAccessOption';
import DocumentAccessPeople from '../page/DocumentAccessPeople';

// Who may edit the pages right under a team or the workspace, for whoever runs them: everyone who
// reads them, or chosen people. It says that project pages are not affected, since the team's row
// in the rail also heads its projects. Each choice saves at once.
export default function DocumentsWorkspaceSpaceSettings({
  space,
  onClose,
}: {
  space: WorkspaceDocumentsSpace;
  onClose: () => void;
}) {
  const t = useTranslations('documents');
  const settings = useDocumentSpaceSettingsQuery(space.key, true).data;
  const update = useUpdateDocumentSpaceSettings(space.key);
  const [pickerOpen, setPickerOpen] = useState(false);
  const selected = settings?.editors === 'selected';
  const team = space.kind === 'team';
  const title = t(team ? 'spaceSettings.teamTitle' : 'spaceSettings.workspaceTitle');
  const place = documentSpacePlace(space);
  const save = (editors: 'everyone' | 'selected', editorIds: string[]) =>
    update.mutate({ editors, editorIds });

  return (
    <Modal
      title={title}
      scope={place && <DialogPlaceName {...place} />}
      description={t(team ? 'spaceSettings.teamHint' : 'spaceSettings.workspaceHint')}
      onClose={onClose}
    >
      {settings ? (
        <div role="radiogroup" aria-label={title} className="flex flex-col">
          <DocumentAccessOption
            icon={Users}
            label={t(team ? 'spaceSettings.teamEveryone' : 'spaceSettings.workspaceEveryone')}
            checked={!selected}
            disabled={update.isPending}
            onSelect={() => save('everyone', settings.editorIds)}
          />
          <div className={cn(selected && '-mx-1.5 rounded-md bg-muted/60 px-1.5 pb-1.5')}>
            <DocumentAccessOption
              icon={UserCheck}
              label={t('spaceSettings.selected')}
              checked={selected}
              disabled={update.isPending}
              onSelect={() => save('selected', settings.editorIds)}
            />
            {selected && (
              <DocumentAccessPeople
                candidates={settings.people.filter((person) => person.kind === 'member')}
                memberIds={settings.editorIds}
                disabled={update.isPending}
                open={pickerOpen}
                onOpenChange={setPickerOpen}
                onChange={(editorIds) => save('selected', editorIds)}
              />
            )}
          </div>
        </div>
      ) : (
        <Skeleton className="h-20 w-full" />
      )}
      <p className="mt-4 text-xs text-muted-foreground">
        {t(team ? 'spaceSettings.teamAdmins' : 'spaceSettings.workspaceAdmins')}
      </p>
    </Modal>
  );
}
