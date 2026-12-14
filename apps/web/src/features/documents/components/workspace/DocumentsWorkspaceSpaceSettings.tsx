'use client';

import { useState } from 'react';
import { UserCheck, Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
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
  const save = (editors: 'everyone' | 'selected', editorIds: string[]) =>
    update.mutate({ editors, editorIds });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {t(team ? 'spaceSettings.teamHint' : 'spaceSettings.workspaceHint')}
          </DialogDescription>
        </DialogHeader>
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
        <p className="text-xs text-muted-foreground">
          {t(team ? 'spaceSettings.teamAdmins' : 'spaceSettings.workspaceAdmins')}
        </p>
      </DialogContent>
    </Dialog>
  );
}
