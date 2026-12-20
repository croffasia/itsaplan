'use client';

import { useTranslations } from 'next-intl';
import { CommandItem } from '@/components/ui/command';
import { splitProjectRef } from '@/utils/paths';
import type { WorkspaceDocumentsSpace } from '../../hooks/useDocumentsOfWorkspace';
import DocumentsProjectKey from '../DocumentsProjectKey';

// A space to pick in the new page picker, found by its name, its project's key or its team: a
// project by its key, a team's or the workspace's own pages by what they are.
export default function DocumentsWorkspaceSpaceItem({
  space,
  disabled,
  onSelect,
}: {
  space: WorkspaceDocumentsSpace;
  disabled?: boolean;
  onSelect: () => void;
}) {
  const t = useTranslations('documents');
  const keywords = [space.name, ...(space.teamName ? [space.teamName] : [])];
  if (space.kind === 'project') keywords.push(splitProjectRef(space.key).key);
  return (
    <CommandItem value={space.key} keywords={keywords} disabled={disabled} onSelect={onSelect}>
      <span className="min-w-0 flex-1 truncate" dir="auto">
        {space.name}
      </span>
      {space.kind === 'project' ? (
        <DocumentsProjectKey projectRef={space.key} className="max-w-16" />
      ) : (
        <span className="shrink-0 text-xs text-muted-foreground">
          {space.kind === 'team' ? t('workspace.teamPages') : t('workspace.workspacePages')}
        </span>
      )}
    </CommandItem>
  );
}
